-- 챙겨주기: 다시 알리기·미확인·받을 수 있는지 안내(07-care, ADR-0017, ADR-0022). CARE-R3, R5, R13
-- 첫 알림은 send_care가 바로 넣는다. 그 뒤 1분마다 cron이 care_tick()을 불러 간격이 지난 챙겨주기의 다음 회차를 넣고,
-- 회차를 다 쓰고 간격이 지나도 확인이 없으면 missed로 바꿔 보호자에게 알린다. 실제 발송은 M2 send-push가 한다.
-- 같은 회차가 두 번 나가지 않도록 행을 for update skip locked로 잡고, outbox에 넣기 전에 sent_count를 올린다.

-- ─── 다시 알리기(CARE-R3) ─────────────────────────────────────────────

-- 간격이 지난 sending 챙겨주기마다 다음 회차를 올리고 푸시 1행을 넣는다. 올린 회차 수를 돌려준다.
-- 차단 여부는 대상 조건에 넣지 않는다. 차단이면 care_push_round가 푸시만 막고 회차·미확인 진행은 같게 해서
-- 보호자가 "다시 알리는 중"이 끝나지 않는 것으로 차단을 눈치채지 못하게 한다(보안 검토, SOC-R6).
-- 오래 밀린 챙겨주기도 건너뛰지 않고 한 회차씩 보낸다(#11 기본안).
create or replace function public.care_dispatch_due(p_limit int default 200)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  c record;
  v_sent int := 0;
begin
  for c in
    select r.id
    from public.care_reminders r
    where r.status = 'sending'
      and r.sent_count < r.max_repeats
      and r.last_sent_at + r.repeat_interval_min * interval '1 minute' <= v_now
    order by r.last_sent_at, r.id
    limit p_limit
    for update skip locked
  loop
    -- 회차를 먼저 올린다(최대 1회 발송). 같은 회차를 두 번 넣지 않게 한다.
    update public.care_reminders r
    set sent_count = r.sent_count + 1, last_sent_at = v_now
    where r.id = c.id;
    perform public.care_push_round(c.id);
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end
$$;
revoke execute on function public.care_dispatch_due(int) from public, anon, authenticated;

-- ─── 미확인(CARE-R5) ──────────────────────────────────────────────────

-- 회차를 다 쓰고 마지막 간격이 지나도 확인이 없으면 missed로 바꾸고 보호자에게 한 번 알린다. 넣은 통보 수를 돌려준다.
create or replace function public.care_mark_missed(p_limit int default 200)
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
  for c in
    select r.id, r.group_id, r.sender_id, r.receiver_id
    from public.care_reminders r
    where r.status = 'sending'
      and r.acknowledged_at is null
      and r.sent_count >= r.max_repeats
      and r.last_sent_at + r.repeat_interval_min * interval '1 minute' <= v_now
    order by r.id
    limit p_limit
    for update skip locked
  loop
    -- 잠금을 기다리는 사이 확인되었으면 건너뛴다(acknowledged는 missed가 되지 않는다).
    update public.care_reminders
    set status = 'missed'
    where id = c.id and status = 'sending' and acknowledged_at is null;
    if found then
      perform public.care_notify(c.group_id, c.sender_id, c.receiver_id, 'missed', c.id);
      v_missed := v_missed + 1;
    end if;
  end loop;
  return v_missed;
end
$$;
revoke execute on function public.care_mark_missed(int) from public, anon, authenticated;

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

-- cron(1분마다)용: 다시 알리기 후 미확인 처리. {sent, missed}를 돌려준다. service_role만.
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

  if v_sent + v_missed > 0 then
    perform public.kick_send_push();
  end if;
  return jsonb_build_object('sent', v_sent, 'missed', v_missed);
end
$$;
revoke execute on function public.care_tick() from public, anon, authenticated;
grant execute on function public.care_tick() to service_role;

-- ─── 받을 수 있는지 안내(CARE-R13) ────────────────────────────────────

-- 보내기 화면 안내용: 받는 사람이 알림을 받을 수 있어 보이는가. 호출자와 받는 사람 모두 그 그룹 현재 멤버여야 한다
-- (그룹 밖 사람이 임의 사용자의 최근 접속 여부를 알아내지 못하게).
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
  if v_uid is null
     or not public.is_active_member(p_group_id, v_uid)
     or not public.is_active_member(p_group_id, p_receiver_id) then
    raise exception using errcode = 'P0001', message = 'care_not_member';
  end if;
  return not public.care_receiver_unreachable(p_receiver_id);
end
$$;
revoke execute on function public.care_receiver_reachable(uuid, uuid) from public, anon;
grant execute on function public.care_receiver_reachable(uuid, uuid) to authenticated;
