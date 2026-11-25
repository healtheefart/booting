-- 챙겨주기: 발송 대상 선정·반복·미확인·확인·받지 못할 수 있음 안내(07-care, ADR-0017). CARE-R2~R5, R13
-- 1분마다 cron이 care_tick()을 부른다. 회차마다 push_outbox에 1행을 넣고, 실제 발송은 M2 send-push가 한다.
-- 같은 회차가 두 번 나가지 않도록 인스턴스를 for update skip locked로 잡고, outbox에 넣기 전에 sent_count를 올린다.

-- ─── 받지 못할 수 있음(CARE-R13) ──────────────────────────────────────

-- 받는 사람이 푸시를 받지 못할 수 있는가: 토큰 0개, 또는 마지막 접속이 없거나 14일보다 오래됨.
-- (send-push가 DeviceNotRegistered 토큰을 지우므로 "모든 토큰이 무효"는 다음 회차에 "토큰 0개"로 잡힌다.)
create or replace function public.care_receiver_unreachable(p_receiver uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.push_tokens t where t.user_id = p_receiver)
      or coalesce(
           (select p.last_seen_at is null or p.last_seen_at < public.app_now() - interval '14 days'
              from public.profiles p where p.id = p_receiver),
           true)
$$;
revoke execute on function public.care_receiver_unreachable(uuid) from public, anon, authenticated;

-- 보호자에게 "받지 못할 수 있어요"를 보낸다. 같은 알림에 KST 달력 날짜 하루 한 번만. 보냈으면 true.
create or replace function public.care_warn_unreachable(p_reminder_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (public.app_now() at time zone 'Asia/Seoul')::date;
  r public.care_reminders;
  v_prev text := coalesce(nullif(current_setting('app.care_rpc', true), ''), 'off');
begin
  -- 같은 알림의 동시 안내를 줄 세운다. 발송은 인스턴스를 잡은 채 여기로 오고, RPC·트리거는 알림 → 인스턴스 순서로
  -- 잠그므로 기다리면 교착이 난다. 못 잡으면 건너뛰고 다음 회차에 다시 시도한다.
  select * into r from public.care_reminders where id = p_reminder_id for update skip locked;
  if not found or r.last_warned_on is not distinct from v_today then
    return false;
  end if;

  perform set_config('app.care_rpc', 'on', true);
  update public.care_reminders set last_warned_on = v_today where id = r.id;
  perform set_config('app.care_rpc', v_prev, true);

  perform public.care_notify(r.id, 'unreachable');
  return true;
end
$$;
revoke execute on function public.care_warn_unreachable(uuid) from public, anon, authenticated;

-- ─── 발송(CARE-R2, R3) ────────────────────────────────────────────────

-- 보낼 때가 된 인스턴스마다 받는 사람에게 care_reminder 1행을 넣는다. 넣은 행 수를 돌려준다.
-- 첫 회차는 scheduled_at이 되면, 다음 회차는 마지막 발송 후 repeat_interval_min분이 지나면 보낸다.
-- 오래 밀린 인스턴스도 건너뛰지 않고 보낸다.
create or replace function public.care_dispatch_due(p_limit int default 200)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  c record;
  v_n int;
  v_sent int := 0;
begin
  for c in
    select i.id, r.id as reminder_id, r.group_id, r.sender_id, r.receiver_id, r.message, r.max_repeats,
           r.last_warned_on
    from public.care_reminder_instances i
    join public.care_reminders r on r.id = i.reminder_id
    -- care_generate_tomorrow는 잠그지 않고 읽으므로 알림 상태를 여기서 다시 본다.
    where r.status = 'active'
      and r.enabled
      and not public.care_blocked(r.receiver_id, r.sender_id)
      and i.status in ('pending', 'sending')
      and i.sent_count < r.max_repeats
      and (
        (i.sent_count = 0 and i.scheduled_at <= v_now)
        or (i.sent_count > 0 and i.last_sent_at + r.repeat_interval_min * interval '1 minute' <= v_now)
      )
    order by i.scheduled_at, i.id
    limit p_limit
    for update of i skip locked
  loop
    -- 회차를 먼저 올린다. 같은 회차를 두 번 넣지 않게 한다.
    update public.care_reminder_instances i
    set sent_count = i.sent_count + 1, last_sent_at = v_now, status = 'sending'
    where i.id = c.id
    returning i.sent_count into v_n;

    insert into public.push_outbox (user_id, group_id, kind, title, body, data, thread_id, category_id)
    values (
      c.receiver_id, c.group_id, 'care_reminder',
      public.nickname_of(c.sender_id) || '님의 챙겨주기',
      c.message || ' (' || v_n || '/' || c.max_repeats || ')',
      jsonb_build_object('kind', 'care_reminder', 'instanceId', c.id),
      null, 'care_reminder'
    );
    v_sent := v_sent + 1;

    -- 오늘(KST) 이미 안내했으면 알림 행을 잠그러 가지 않는다(불필요한 잠금 줄이기).
    if c.last_warned_on is distinct from (v_now at time zone 'Asia/Seoul')::date
       and public.care_receiver_unreachable(c.receiver_id) then
      perform public.care_warn_unreachable(c.reminder_id);
    end if;
  end loop;
  return v_sent;
end
$$;
revoke execute on function public.care_dispatch_due(int) from public, anon, authenticated;

-- ─── 미확인(CARE-R5) ──────────────────────────────────────────────────

-- 마지막 회차 후 간격이 지나도 확인이 없으면 missed로 바꾸고 보호자에게 missed를 한 번 보낸다. 바꾼 개수를 돌려준다.
-- 알림이 active이고 켜져 있지 않으면(그만 받기·꺼짐·끝남) 이벤트 없이 canceled로 정리한다.
create or replace function public.care_mark_missed()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  c record;
  v_missed int := 0;
begin
  -- 끝난 알림에 남은 인스턴스를 정리한다(RPC·트리거와 경쟁해 남은 것, 잠그지 않는 생성이 만든 것).
  update public.care_reminder_instances i
  set status = 'canceled'
  from public.care_reminders r
  where r.id = i.reminder_id
    and i.status in ('pending', 'sending')
    and not (r.status = 'active' and r.enabled);

  for c in
    select i.id, r.id as reminder_id
    from public.care_reminder_instances i
    join public.care_reminders r on r.id = i.reminder_id
    where i.status = 'sending'
      and i.acknowledged_at is null
      and i.sent_count >= r.max_repeats
      and i.last_sent_at + r.repeat_interval_min * interval '1 minute' <= v_now
      and r.status = 'active'
      and r.enabled
    order by i.scheduled_at, i.id
    for update of i skip locked
  loop
    -- 잠금을 기다리는 사이 확인되었으면 건너뛴다(acknowledged는 missed가 되지 않는다).
    update public.care_reminder_instances
    set status = 'missed'
    where id = c.id and status = 'sending' and acknowledged_at is null;
    if found then
      perform public.care_notify(c.reminder_id, 'missed', c.id);
      v_missed := v_missed + 1;
    end if;
  end loop;
  return v_missed;
end
$$;
revoke execute on function public.care_mark_missed() from public, anon, authenticated;

-- ─── send-push 깨우기 미루기 ──────────────────────────────────────────
-- M2의 문 트리거(push_outbox_after_insert_kick)는 INSERT 문마다 send-push를 깨운다. 발송·미확인 처리는 행마다
-- INSERT하므로 그대로 두면 한 번의 care_tick이 수백 번 HTTP를 부를 수 있다.
-- app.push_kick_defer가 'on'이면 깨우지 않고, care_tick이 끝에 한 번만 깨운다.
-- 이미 적용된 M2 마이그레이션은 고치지 않고 여기서 다시 정의한다. 나머지 동작은 M2와 같다.
create or replace function public.push_outbox_after_insert_kick()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.push_kick_defer', true), '') = 'on' then
    return null;
  end if;
  if exists (select 1 from inserted_rows) then
    perform public.kick_send_push();
  end if;
  return null;
end
$$;
revoke execute on function public.push_outbox_after_insert_kick() from public, anon, authenticated;

-- cron(1분마다)용: 발송 후 미확인 처리. {sent, missed}를 돌려준다. service_role만.
-- 그 사이 넣은 outbox 행은 모아서 마지막에 send-push를 한 번만 깨운다.
create or replace function public.care_tick()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sent int;
  v_missed int;
  v_prev text := coalesce(nullif(current_setting('app.push_kick_defer', true), ''), 'off');
begin
  perform set_config('app.push_kick_defer', 'on', true);
  v_sent := public.care_dispatch_due();
  v_missed := public.care_mark_missed();
  perform set_config('app.push_kick_defer', v_prev, true);

  -- 받지 못할 수 있음 안내는 발송한 회차 안에서만 넣으므로 sent + missed가 0이면 넣은 행도 없다.
  if v_sent + v_missed > 0 then
    perform public.kick_send_push();
  end if;
  return jsonb_build_object('sent', v_sent, 'missed', v_missed);
end
$$;
revoke execute on function public.care_tick() from public, anon, authenticated;
grant execute on function public.care_tick() to service_role;

-- ─── RPC ──────────────────────────────────────────────────────────────

-- 받는 사람이 확인한다(CARE-R4). 처음 확인할 때만 acknowledged로 바꾸고 보호자에게 알린다.
-- active 알림의 missed 인스턴스는 늦은 확인도 받는다. 취소된 인스턴스나, 알림이 active가 아니면(그만 받기, 그룹 이탈로 종료 등)
-- care_instance_closed.
create or replace function public.acknowledge_reminder(p_instance_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  c record;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  -- 발송·미확인 처리와 줄 세우려고 인스턴스 행을 잠근다.
  -- 알림 행은 잠그지 않고 상태만 읽는다(잠금 순서 알림 → 인스턴스를 거스르지 않게).
  select i.id, i.status, i.acknowledged_at, r.id as reminder_id, r.sender_id, r.receiver_id,
         r.status as reminder_status
  into c
  from public.care_reminder_instances i
  join public.care_reminders r on r.id = i.reminder_id
  where i.id = p_instance_id
  for update of i;
  if not found or v_uid not in (c.sender_id, c.receiver_id) then
    raise exception using errcode = 'P0001', message = 'care_not_found';
  end if;
  if c.receiver_id <> v_uid then
    raise exception using errcode = 'P0001', message = 'care_not_receiver';
  end if;
  if c.status = 'canceled' or c.reminder_status <> 'active' then
    raise exception using errcode = 'P0001', message = 'care_instance_closed';
  end if;
  if c.acknowledged_at is not null then
    return;
  end if;

  update public.care_reminder_instances
  set acknowledged_at = public.app_now(), status = 'acknowledged'
  where id = c.id;
  perform public.care_notify(c.reminder_id, 'acknowledged', c.id);
end
$$;
revoke execute on function public.acknowledge_reminder(uuid) from public, anon;
grant execute on function public.acknowledge_reminder(uuid) to authenticated;

-- 만들기 화면 안내용(CARE-R13): 받는 사람이 알림을 받을 수 있어 보이는가. 호출자와 받는 사람 모두 그 그룹 현재 멤버여야 한다.
create or replace function public.care_receiver_reachable(p_group_id uuid, p_receiver_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if not (public.is_active_member(p_group_id, v_uid) and public.is_active_member(p_group_id, p_receiver_id)) then
    raise exception using errcode = 'P0001', message = 'care_not_member';
  end if;
  return not public.care_receiver_unreachable(p_receiver_id);
end
$$;
revoke execute on function public.care_receiver_reachable(uuid, uuid) from public, anon;
grant execute on function public.care_receiver_reachable(uuid, uuid) to authenticated;
