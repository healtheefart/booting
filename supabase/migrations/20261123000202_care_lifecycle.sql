-- 챙겨주기: 확인, 보호자별 그만 받기·다시 받기, 보호자 취소(07-care, ADR-0022). CARE-R4, R9, R14, R17, R18
-- 확인은 받는 사람만, 처음 확인할 때만 보호자에게 알린다. 미확인(missed)의 늦은 확인도 받는다(#8 기본안).
-- 그만 받기는 그 그룹에서 그 보호자의 챙겨주기를 더 받지 않고(send_care가 care_stopped), 다시 알리는 중인 것을 멈춘다.

-- 받는 사람이 확인한다(CARE-R4).
-- canceled이거나 보호자·받는 사람 중 한쪽이라도 그 그룹 현재 멤버가 아니면 care_closed(나간 뒤 늦은 확인이
-- 그룹 밖으로 통보되지 않게, 보안 검토). 행을 잠가 다시 알리기·미확인 판정(care_tick)과 줄 세운다.
create or replace function public.acknowledge_reminder(p_reminder_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  r public.care_reminders;
begin
  select * into r from public.care_reminders where id = p_reminder_id for update;
  if not found or v_uid is null or v_uid not in (r.sender_id, r.receiver_id) then
    raise exception using errcode = 'P0001', message = 'care_not_found';
  end if;
  if r.receiver_id <> v_uid then
    raise exception using errcode = 'P0001', message = 'care_not_receiver';
  end if;
  -- 이미 확인했으면 아무것도 하지 않는다(보호자 통보는 처음 한 번만). 같은 요청을 다시 보내도 결과가 같게 먼저 본다.
  if r.acknowledged_at is not null then
    return;
  end if;
  if r.status = 'canceled'
     or not public.is_active_member(r.group_id, r.sender_id)
     or not public.is_active_member(r.group_id, r.receiver_id) then
    raise exception using errcode = 'P0001', message = 'care_closed';
  end if;

  update public.care_reminders
  set acknowledged_at = public.app_now(), status = 'acknowledged'
  where id = r.id;
  perform public.care_notify(r.group_id, r.sender_id, r.receiver_id, 'acknowledged', r.id);
end
$$;
revoke execute on function public.acknowledge_reminder(uuid) from public, anon;
grant execute on function public.acknowledge_reminder(uuid) to authenticated;

-- 받는 사람(호출자)이 그 그룹에서 p_sender_id의 챙겨주기를 그만 받는다(CARE-R9).
-- 호출자나 보호자가 그 그룹 현재 멤버가 아니면 care_not_member(행·통보 없음): 혼자인 그룹을 만들어
-- 아무에게나 그만 받기 통보를 보내지 못하게 한다(보안 검토). 처음 그만 받을 때만 보호자에게 알린다.
create or replace function public.stop_care_from(p_group_id uuid, p_sender_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_new int;
begin
  if v_uid is null
     or not public.is_active_member(p_group_id, v_uid)
     or not public.is_active_member(p_group_id, p_sender_id) then
    raise exception using errcode = 'P0001', message = 'care_not_member';
  end if;
  if p_sender_id = v_uid then
    raise exception using errcode = 'P0001', message = 'care_self_receiver';
  end if;
  -- send_care와 같은 키로 줄 세운다(그만 받기 직전에 보낸 챙겨주기가 멈춤에서 빠지지 않게, 코드 리뷰 2026-11-25).
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('care:' || p_group_id::text || ':' || v_uid::text || ':' || p_sender_id::text, 0)
  );

  insert into public.care_stops (group_id, receiver_id, sender_id, created_at)
  values (p_group_id, v_uid, p_sender_id, public.app_now())
  on conflict do nothing;
  get diagnostics v_new = row_count;

  update public.care_reminders
  set status = 'canceled'
  where group_id = p_group_id
    and sender_id = p_sender_id
    and receiver_id = v_uid
    and status = 'sending';

  if v_new > 0 then
    perform public.care_notify(p_group_id, p_sender_id, v_uid, 'stopped');
  end if;
end
$$;
revoke execute on function public.stop_care_from(uuid, uuid) from public, anon;
grant execute on function public.stop_care_from(uuid, uuid) to authenticated;

-- 받는 사람(호출자)이 그 그룹에서 그만 받은 p_sender_id의 챙겨주기를 다시 받는다(CARE-R17, #43).
-- 호출자 자기 행만 지운다. 보호자에게 알리지 않고, 그만 받는 동안 멈춘(canceled) 챙겨주기는 되살리지 않는다.
-- 호출자가 그 그룹 현재 멤버가 아니면 care_not_member. 그만 받지 않았어도 성공(같은 요청을 다시 보내도 결과가 같다).
create or replace function public.resume_care_from(p_group_id uuid, p_sender_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_active_member(p_group_id, v_uid) then
    raise exception using errcode = 'P0001', message = 'care_not_member';
  end if;
  -- send_care·stop_care_from과 같은 키로 줄 세운다.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('care:' || p_group_id::text || ':' || v_uid::text || ':' || p_sender_id::text, 0)
  );
  delete from public.care_stops
  where group_id = p_group_id and receiver_id = v_uid and sender_id = p_sender_id;
end
$$;
revoke execute on function public.resume_care_from(uuid, uuid) from public, anon;
grant execute on function public.resume_care_from(uuid, uuid) to authenticated;

-- 보호자가 다시 알리는 중인 챙겨주기를 취소한다(CARE-R18, #44). 받는 사람에게 알리지 않는다.
-- 없거나 남의 것이면 care_not_found, 받는 사람이 부르면 care_not_sender, 확인·미확인으로 끝났으면 care_closed.
-- 이미 취소된 것은 아무것도 하지 않고 성공. 행을 잠가 다시 알리기·미확인 판정(care_tick)과 줄 세운다.
create or replace function public.cancel_care(p_reminder_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  r public.care_reminders;
begin
  select * into r from public.care_reminders where id = p_reminder_id for update;
  if not found or v_uid is null or v_uid not in (r.sender_id, r.receiver_id) then
    raise exception using errcode = 'P0001', message = 'care_not_found';
  end if;
  if r.sender_id <> v_uid then
    raise exception using errcode = 'P0001', message = 'care_not_sender';
  end if;
  if r.status = 'canceled' then
    return;
  end if;
  if r.status <> 'sending' then
    raise exception using errcode = 'P0001', message = 'care_closed';
  end if;

  update public.care_reminders set status = 'canceled' where id = r.id;
end
$$;
revoke execute on function public.cancel_care(uuid) from public, anon;
grant execute on function public.cancel_care(uuid) to authenticated;
