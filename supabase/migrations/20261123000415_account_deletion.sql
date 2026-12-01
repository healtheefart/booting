-- 앱 안 계정 삭제(08-social, M5 Task 7, ADR-0007). SOC-R7, R13, REC-R12
-- 흐름: 앱 → Edge Function delete-account(요청 JWT의 사용자만) → Apple 토큰 철회·카카오 연결 끊기(실패해도 계속)
--       → delete_account_data(uid)(이 파일, service_role 전용) → auth.admin.deleteUser(uid).
-- 메시지·댓글은 본문을 남기고 작성자를 지운 뒤 author_deleted = true로 표시한다(앱은 "탈퇴한 사용자").
-- 기록·영상·썸네일·활동 소식·챙겨주기·프로필·푸시 토큰은 지운다. owner였던 그룹은 자동 승계, 혼자였던 그룹은 지운다.
-- 이미 적용된 마이그레이션은 고치지 않고 여기서 열을 더하고 함수·view를 다시 만든다. 다시 만든 것은 권한을 다시 적는다.

-- ─── 열 ───────────────────────────────────────────────────────────────

-- 탈퇴한 작성자 표시. 앱 역할에는 이 열의 insert 권한을 주지 않는다(20261123000102의 열 권한 그대로).
alter table public.messages add column if not exists author_deleted boolean not null default false;
-- comments.author_deleted는 20261123000302에서 이미 만들었다(M4). 없는 환경을 위해 같은 정의로 둔다.
alter table public.comments add column if not exists author_deleted boolean not null default false;
-- 만든 사람이 탈퇴해도 챌린지는 남는다(20261123000004에서 이미 nullable·on delete set null).
alter table public.challenges alter column created_by drop not null;

-- view chat_messages는 만든 시점의 messages 열로 고정된다(m.*). 새 열(author_deleted)이 보이게 다시 만든다.
-- 정의는 20261123000413과 같다. security_invoker라 messages RLS(같은 그룹 멤버, 신고 숨김)를 그대로 따른다.
drop view public.chat_messages;
create view public.chat_messages
with (security_invoker = true)
as
select m.*,
       (
         public.is_blocked_by_me(m.sender_id)
         or (m.type = 'system' and m.system_kind = 'activity' and m.ref_type = 'record'
             and public.is_blocked_record_owner(m.ref_id))
       ) as is_blocked_sender
from public.messages m;
revoke all on public.chat_messages from public, anon, authenticated;
grant select on public.chat_messages to authenticated;

-- ─── 하루 영상 댓글·리액션 정리(REC-R12, 결정 M5-Q8 #23) ─────────────────

-- (user, challenge, day_key)에 남은 기록이 0건이면 그 하루 영상에 달린 댓글·리액션을 지운다. 1건이라도 남으면 그대로.
-- 내부 전용. 같은 하루 영상의 동시 삭제가 서로의 삭제를 못 보고 둘 다 "남아 있음"으로 끝나지 않게 키로 줄 세운다.
create or replace function public.purge_empty_day_reel(p_user_id uuid, p_challenge_id uuid, p_day_key date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(
    hashtext('day_reel:' || p_user_id::text || ':' || p_challenge_id::text || ':' || p_day_key::text)
  );
  if exists (
    select 1 from public.records r
    where r.user_id = p_user_id and r.challenge_id = p_challenge_id and r.day_key = p_day_key
  ) then
    return;
  end if;
  delete from public.comments
   where target_type = 'day_reel'
     and reel_user_id = p_user_id and reel_challenge_id = p_challenge_id and reel_day_key = p_day_key;
  delete from public.reactions
   where target_type = 'day_reel'
     and reel_user_id = p_user_id and reel_challenge_id = p_challenge_id and reel_day_key = p_day_key;
end
$$;
revoke execute on function public.purge_empty_day_reel(uuid, uuid, date) from public, anon, authenticated;

-- 본인 기록만. 영상·썸네일(만료돼 null이면 건너뜀) 삭제 예약 → 활동 소식 메시지 삭제 → 기록 삭제
-- → 그날 남은 기록이 없으면 하루 영상 댓글·리액션 삭제(REC-R12). 1~3단계와 본인 확인·권한은 20261123000402와 같다.
-- 하루 영상 키(user_id, challenge_id, day_key)는 잠근 기록 행에서만 가져온다(호출자 입력을 쓰지 않는다).
-- 진행률은 records에서 계산하는 함수라서 자동으로 다시 계산된다. 기록에 단 반응·댓글은 cascade.
create or replace function public.delete_record(p_record_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_r public.records%rowtype;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  select * into v_r from public.records where id = p_record_id for update;
  if not found or v_r.user_id <> v_uid then
    raise exception using errcode = 'P0001', message = 'not_allowed';
  end if;

  insert into public.storage_deletions (bucket, path)
  select 'records', p from unnest(array[v_r.video_path, v_r.thumb_path]) p where p is not null;

  delete from public.messages where ref_type = 'record' and ref_id = p_record_id;
  delete from public.records where id = p_record_id;

  perform public.purge_empty_day_reel(v_r.user_id, v_r.challenge_id, v_r.day_key);
end
$$;
revoke execute on function public.delete_record(uuid) from public, anon;
grant execute on function public.delete_record(uuid) to authenticated;

-- ─── 탈퇴 정리 ────────────────────────────────────────────────────────

-- 한 사용자의 앱 데이터를 지운다(SOC-R13, ADR-0007). delete-account Edge Function(service_role)만 부른다.
-- 멱등: 두 번 불러도 오류 없이 같은 결과다(auth 삭제가 실패해 다시 부르는 경우).
-- 순서(08 설계):
--   1. 현재 멤버인 그룹: groups 행 잠금 → 남은 현재 멤버가 본인뿐이면 delete_group_rows, 아니면 멤버십 삭제 후 owner였으면 succeed_owner
--   2. 챙겨주기(보낸·받은)와 그만 받기(양쪽)
--   3. 본인 기록(이미 나간 그룹 포함): 활동 소식 삭제 → 영상·썸네일 경로 예약 → 하루 영상 댓글·리액션 삭제 → 기록 삭제, 아바타 접두사 예약
--   4. 메시지·댓글: 작성자 지우고 author_deleted = true(본문은 그대로)
--   5. 리액션, 찌르기(보낸·받은), 차단(양쪽), 본인이 낸 신고, 푸시 토큰, 챌린지 참여, 남은 멤버십, 내보냄 기록
--      (남이 탈퇴자를 신고한 행은 운영 확인을 위해 남긴다)
--   6. 만든 챌린지는 남기고 created_by = null, 프로필 삭제
create or replace function public.delete_account_data(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gid uuid;
  v_role text;
begin
  if p_user_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_user';
  end if;

  -- 1. 그룹: 나가기(leave_group)와 같은 잠금 순서로 동시 나가기·수락과 줄을 맞춘다.
  for v_gid in
    select gm.group_id from public.group_members gm
    where gm.user_id = p_user_id and gm.left_at is null
    order by gm.group_id
  loop
    perform 1 from public.groups where id = v_gid for update;
    select role into v_role
    from public.group_members
    where group_id = v_gid and user_id = p_user_id and left_at is null;
    continue when v_role is null; -- 잠그는 사이에 나갔거나 그룹이 지워졌다

    if not exists (
      select 1 from public.group_members
      where group_id = v_gid and left_at is null and user_id <> p_user_id
    ) then
      perform public.delete_group_rows(v_gid);
    else
      delete from public.group_members where group_id = v_gid and user_id = p_user_id;
      if v_role = 'owner' then
        perform public.succeed_owner(v_gid);
      end if;
    end if;
  end loop;

  -- 2. 챙겨주기
  delete from public.care_reminders where p_user_id in (sender_id, receiver_id);
  delete from public.care_stops where p_user_id in (sender_id, receiver_id);

  -- 3. 기록. 활동 소식은 기록 id로 찾으므로 기록보다 먼저 지운다(결정 M5-Q5 #22). 입장·나감·방장 notice는 남긴다.
  delete from public.messages m
   where m.type = 'system' and m.system_kind = 'activity' and m.ref_type = 'record'
     and m.ref_id in (select r.id from public.records r where r.user_id = p_user_id);

  insert into public.storage_deletions (bucket, path)
  select 'records', p
  from public.records r
  cross join lateral unnest(array[r.video_path, r.thumb_path]) p
  where r.user_id = p_user_id and p is not null;

  -- 기록이 모두 지워지므로 탈퇴자의 하루 영상은 모두 비게 된다(REC-R12, 결정 M5-Q8 #23).
  delete from public.comments where target_type = 'day_reel' and reel_user_id = p_user_id;
  delete from public.reactions where target_type = 'day_reel' and reel_user_id = p_user_id;

  delete from public.records where user_id = p_user_id;

  -- 아바타({uid}/avatar.jpg). 프로필이 남아 있을 때만 넣어 두 번째 호출에서 같은 행이 또 생기지 않게 한다.
  insert into public.storage_deletions (bucket, path, is_prefix)
  select 'avatars', p_user_id::text || '/', true
  where exists (select 1 from public.profiles where id = p_user_id);

  -- 4. 메시지·댓글은 남기고 작성자만 지운다
  update public.messages set sender_id = null, author_deleted = true where sender_id = p_user_id;
  update public.comments set user_id = null, author_deleted = true where user_id = p_user_id;

  -- 5. 사람에 딸린 행
  delete from public.reactions where user_id = p_user_id;
  delete from public.nudges where p_user_id in (from_user_id, to_user_id);
  delete from public.blocks where p_user_id in (blocker_id, blocked_id);
  delete from public.reports where reporter_id = p_user_id;
  delete from public.push_tokens where user_id = p_user_id;
  delete from public.challenge_participants where user_id = p_user_id;
  delete from public.group_members where user_id = p_user_id;
  delete from public.group_bans where user_id = p_user_id;

  -- 6. 만든 챌린지는 남긴다. 프로필을 지운다(push_outbox 등 남은 프로필 참조는 cascade·set null)
  update public.challenges set created_by = null where created_by = p_user_id;
  delete from public.profiles where id = p_user_id;
end
$$;
revoke execute on function public.delete_account_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid) to service_role;
