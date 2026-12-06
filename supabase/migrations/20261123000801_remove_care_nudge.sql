-- 챙겨주기·찌르기 걷어 내기(07-care 없앰, 08-social SOC-R3·R10·R11 없앰, ADR-0033, M8 Task 1).
-- 순서: cron care-tick 해제 → push_outbox의 nudge·care_* 행 지우기 → kind check 좁히기
--       → 챙겨주기·찌르기를 부르던 함수(register_cron_jobs, delete_account_data) 다시 만들기
--       → 트리거·함수·표 지우기.
-- 이미 적용된 마이그레이션은 고치지 않는다. 함수는 최신 정의(20261123000414·20261123000703)를 복사해 줄만 뺐고,
-- 권한(security definer, search_path, grant·revoke)은 그대로 다시 적는다.
-- 남긴 것(공용): push_outbox.category_id, push_outbox_after_insert_kick()의 app.push_kick_defer, claim_push_batch().

-- ─── cron care-tick 해제 ──────────────────────────────────────────────
-- pg_cron이 없는 곳(PGlite·로컬)에서는 건너뛰고, 작업이 없어도 건너뛴다.
do $$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'care-tick'$q$;
  end if;
end
$$;

-- ─── 푸시 대기열 ──────────────────────────────────────────────────────
-- 앱 출시 전이라 데이터는 옮기지 않고 지운다(07-care requirements).
delete from public.push_outbox where kind in ('nudge', 'care_reminder', 'care_status');

alter table public.push_outbox drop constraint push_outbox_kind_check;
alter table public.push_outbox add constraint push_outbox_kind_check
  check (kind in ('chat', 'activity', 'media_expiring', 'report'));

-- ─── 예약 작업 등록 ───────────────────────────────────────────────────

-- 20261123000414와 같다. care-tick 줄만 뺐다(여섯 작업). 이미 등록된 care-tick은 위에서 해제했다.
create or replace function public.register_cron_jobs()
returns int
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron 없음: cron 작업을 등록하지 않음';
    return 0;
  end if;
  -- cron 스키마는 PGlite에 없으므로 동적 SQL로 부른다(Global Constraints)
  execute $q$select cron.schedule('send-push-every-minute', '* * * * *', 'select public.kick_send_push()')$q$;
  execute $q$select cron.schedule('notify-media-expiring', '0 1 1 * *', 'select public.notify_media_expiring()')$q$;
  execute $q$select cron.schedule('purge-storage', '*/5 * * * *', 'select public.kick_purge_storage()')$q$;
  execute $q$select cron.schedule('expire-record-media', '30 19 * * *', 'select public.expire_record_media()')$q$;
  -- 매일 20:00 UTC(= 05:00 KST)
  execute $q$select cron.schedule('purge-old-reports', '0 20 * * *', 'select public.purge_old_reports()')$q$;
  -- 5분마다: 운영자 알림이 아직 outbox에 들어가지 않은 신고를 다시 깨운다(#194)
  execute $q$select cron.schedule('retry-operator-notices', '*/5 * * * *', 'select public.retry_operator_notices()')$q$;
  return 6;
end
$$;
revoke execute on function public.register_cron_jobs() from public, anon, authenticated;
grant execute on function public.register_cron_jobs() to service_role;

-- ─── 탈퇴 정리(SOC-R13) ──────────────────────────────────────────────

-- 20261123000703과 같다. 챙겨주기·찌르기 지우기 줄만 뺐다.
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

  -- 2. 기록. 활동 소식은 기록 id로 찾으므로 기록보다 먼저 지운다(결정 M5-Q5 #22). 입장·나감·방장 notice는 남긴다.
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

  -- 3. 메시지는 남기고 작성자만 지운다
  update public.messages set sender_id = null, author_deleted = true where sender_id = p_user_id;

  -- 4. 사람에 딸린 행
  delete from public.reactions where user_id = p_user_id;
  delete from public.blocks where p_user_id in (blocker_id, blocked_id);
  delete from public.reports where reporter_id = p_user_id;
  delete from public.push_tokens where user_id = p_user_id;
  delete from public.challenge_participants where user_id = p_user_id;
  delete from public.group_members where user_id = p_user_id;
  delete from public.group_bans where user_id = p_user_id;

  -- 5. 만든 챌린지는 남긴다. 프로필을 지운다(push_outbox 등 남은 프로필 참조는 cascade·set null)
  update public.challenges set created_by = null where created_by = p_user_id;
  delete from public.profiles where id = p_user_id;
end
$$;
revoke execute on function public.delete_account_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid) to service_role;

-- ─── 챙겨주기·찌르기 트리거·함수·표 ───────────────────────────────────

drop trigger group_members_care_end_left on public.group_members;
drop trigger group_members_care_end_delete on public.group_members;

drop function public.send_nudge(uuid, uuid);
drop function public.nudge_targets(uuid);
drop function public.is_current_participant(uuid, uuid);

drop function public.care_list(uuid, int);
drop function public.care_tick();
drop function public.care_dispatch_due(int);
drop function public.care_mark_missed(int);
drop function public.care_receiver_reachable(uuid, uuid);
drop function public.group_members_care_end();
drop function public.end_care_for_member(uuid, uuid);
drop function public.send_care(uuid, uuid, text, text, int, int);
drop function public.cancel_care(uuid);
drop function public.resume_care_from(uuid, uuid);
drop function public.stop_care_from(uuid, uuid);
drop function public.acknowledge_reminder(uuid);
drop function public.care_notify(uuid, uuid, uuid, text, uuid);
drop function public.care_push_round(uuid);
drop function public.care_receiver_unreachable(uuid);
drop function public.care_blocked(uuid, uuid);
drop function public.is_active_member(uuid, uuid);

drop table public.care_reminders cascade;
drop table public.care_stops cascade;
drop table public.nudges cascade;
