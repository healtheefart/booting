-- 댓글 없애기(08-social SOC-R2 없앰, ADR-0035, M7 Task 8). 댓글 대신 채팅 답장을 쓴다.
-- 순서: 댓글 대상 신고·숨김 행 지우기 → 신고·숨김 종류 check 좁히기 → 댓글을 부르는 함수 다시 만들기
--       → 댓글 RPC 지우기 → comments 표 지우기(정책·색인은 함께 지워진다).
-- 이미 적용된 마이그레이션은 고치지 않는다. 함수는 최신 정의(20261123000414·20261123000415)를 복사해 댓글 줄만 뺐고,
-- 권한(security definer, search_path, grant·revoke)은 그대로 다시 적는다.

-- ─── 댓글 대상 신고·숨김 행 ──────────────────────────────────────────

delete from public.reports where target_type = 'comment';
delete from public.report_hides where target_type = 'comment';
delete from public.hidden_contents where target_type = 'comment';

alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('record', 'message', 'user'));
alter table public.report_hides drop constraint report_hides_target_type_check;
alter table public.report_hides add constraint report_hides_target_type_check
  check (target_type in ('record', 'message'));
alter table public.hidden_contents drop constraint hidden_contents_target_type_check;
alter table public.hidden_contents add constraint hidden_contents_target_type_check
  check (target_type in ('record', 'message'));

-- ─── 신고(SOC-R5) ─────────────────────────────────────────────────────

-- 20261123000414와 같다. 대상 종류에서 'comment'만 뺐다.
create or replace function public.report_content(p_target_type text, p_target_id uuid, p_reason text, p_detail text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_detail text := nullif(pg_catalog.btrim(p_detail), '');
  v_group uuid;
  v_author uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_target_type is null or p_target_type not in ('record', 'message', 'user')
     or p_target_id is null
     or p_reason is null or p_reason not in ('spam', 'abuse', 'sexual', 'violence', 'other')
     or char_length(v_detail) > 200
     or (p_reason = 'other' and v_detail is null)
     or (p_target_type = 'user' and p_target_id = v_uid) then
    raise exception using errcode = 'P0001', message = 'invalid_report';
  end if;

  if p_target_type = 'user' then
    if not public.shares_group_with(p_target_id) then
      raise exception using errcode = 'P0001', message = 'not_member';
    end if;
    v_group := null;
    v_author := p_target_id;
  else
    if p_target_type = 'record' then
      select public.group_of_challenge(r.challenge_id), r.user_id into v_group, v_author
      from public.records r where r.id = p_target_id;
    else
      select m.group_id, m.sender_id into v_group, v_author from public.messages m where m.id = p_target_id;
    end if;
    if v_group is null or not public.is_group_member(v_group) then
      raise exception using errcode = 'P0001', message = 'not_member';
    end if;
  end if;

  -- 같은 대상의 동시 신고를 줄 세운다(트리거의 신고자 수 세기가 앞선 신고를 보게).
  perform pg_advisory_xact_lock(hashtext('report:' || p_target_type || ':' || p_target_id::text));

  -- 트리거(reports_after_insert)가 곧바로 운영자 알림을 깨우므로 그 시각을 첫 시도로 찍는다
  insert into public.reports (
    reporter_id, target_type, target_id, target_author_id, group_id, reason, detail, created_at, last_notify_attempt_at
  )
  values (
    v_uid, p_target_type, p_target_id, v_author, v_group, p_reason, v_detail, public.app_now(), public.app_now()
  )
  on conflict (reporter_id, target_type, target_id) do nothing;

  -- 기록·메시지는 신고한 사람에게 계속 숨긴다(사용자 신고는 숨기지 않는다, 결정 #20).
  if p_target_type <> 'user' then
    insert into public.report_hides (user_id, target_type, target_id, created_at)
    values (v_uid, p_target_type, p_target_id, public.app_now())
    on conflict (user_id, target_type, target_id) do nothing;
  end if;
end
$$;
revoke execute on function public.report_content(text, uuid, text, text) from public, anon;
grant execute on function public.report_content(text, uuid, text, text) to authenticated;

-- ─── 하루 영상 리액션 정리(REC-R12) ──────────────────────────────────

-- 20261123000415와 같다. 댓글 지우기 줄만 뺐다.
-- (user, challenge, day_key)에 남은 기록이 0건이면 그 하루 영상에 달린 리액션을 지운다. 1건이라도 남으면 그대로.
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
  delete from public.reactions
   where target_type = 'day_reel'
     and reel_user_id = p_user_id and reel_challenge_id = p_challenge_id and reel_day_key = p_day_key;
end
$$;
revoke execute on function public.purge_empty_day_reel(uuid, uuid, date) from public, anon, authenticated;

-- delete_record(20261123000415)는 comments를 직접 부르지 않고 purge_empty_day_reel만 부르므로 그대로 둔다.

-- ─── 탈퇴 정리(SOC-R13) ──────────────────────────────────────────────

-- 20261123000415와 같다. 하루 영상 댓글 지우기와 댓글 작성자 지우기 줄만 뺐다.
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
  delete from public.reactions where target_type = 'day_reel' and reel_user_id = p_user_id;

  delete from public.records where user_id = p_user_id;

  -- 아바타({uid}/avatar.jpg). 프로필이 남아 있을 때만 넣어 두 번째 호출에서 같은 행이 또 생기지 않게 한다.
  insert into public.storage_deletions (bucket, path, is_prefix)
  select 'avatars', p_user_id::text || '/', true
  where exists (select 1 from public.profiles where id = p_user_id);

  -- 4. 메시지는 남기고 작성자만 지운다
  update public.messages set sender_id = null, author_deleted = true where sender_id = p_user_id;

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

-- ─── 댓글 RPC와 표 ───────────────────────────────────────────────────

drop function public.add_comment(uuid, text, uuid, uuid, uuid, date, text);
drop function public.delete_comment(uuid);
drop table public.comments;
