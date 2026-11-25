-- 챙겨주기: 인스턴스 생성과 수락·거절·그만 받기·받는 사람 바꾸기·수정 반영(07-care). CARE-R1, R6, R8~R10
-- 하루 중 언제 보낼지(인스턴스)는 KST 달력 날짜 기준으로 만든다. 요일은 4시 day_key가 아니라 KST 달력 날짜로 본다.
-- 보호 컬럼(status 등)을 바꾸는 RPC는 app.care_rpc 플래그를 잠깐 켰다가 들어올 때의 값으로 바로 되돌린다.

-- ─── 인스턴스 생성 ────────────────────────────────────────────────────

-- [p_from, p_to) 안에서 days에 맞는 요일의 times마다 인스턴스를 만든다. 이미 있는 시각은 건너뛴다. 만든 개수를 돌려준다.
create or replace function public.care_generate_instances(p_reminder_id uuid, p_from timestamptz, p_to timestamptz)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.care_reminders;
  v_d date;
  v_last date;
  v_t time;
  v_at timestamptz;
  v_n int := 0;
  v_rows int;
begin
  -- for share: 일일 생성이 옛 times를 읽는 사이 보호자의 시각 수정이 끼어들어 옛·새 시각이 함께 생기지 않게 한다(알림 → 인스턴스 잠금 순서)
  select * into r from public.care_reminders where id = p_reminder_id for share;
  if not found or p_to <= p_from then
    return 0;
  end if;
  v_d := (p_from at time zone 'Asia/Seoul')::date;
  v_last := ((p_to - interval '1 microsecond') at time zone 'Asia/Seoul')::date;
  while v_d <= v_last loop
    if extract(isodow from v_d)::smallint = any (r.days) then
      foreach v_t in array r.times loop
        v_at := (v_d + v_t) at time zone 'Asia/Seoul';
        if v_at >= p_from and v_at < p_to then
          insert into public.care_reminder_instances (reminder_id, scheduled_at)
          values (r.id, v_at)
          on conflict (reminder_id, scheduled_at) do nothing;
          get diagnostics v_rows = row_count;
          v_n := v_n + v_rows;
        end if;
      end loop;
    end if;
    v_d := v_d + 1;
  end loop;
  return v_n;
end
$$;
revoke execute on function public.care_generate_instances(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- 하루 한 번(cron): active이고 켜진 알림 전부에 지금부터 KST 모레 00:00 전까지 인스턴스를 만든다(내일 하루 + 오늘 남은 시각).
-- 수락·수정 때와 같은 창이라, 하루 실행이 빠져도 다음 실행이 오늘 남은 시각을 메운다. on conflict로 이미 있는 시각은 건너뛴다.
create or replace function public.care_generate_tomorrow()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := public.app_now();
  v_to timestamptz := (date_trunc('day', public.app_now() at time zone 'Asia/Seoul') + interval '2 days') at time zone 'Asia/Seoul';
  v_id uuid;
  v_n int := 0;
begin
  for v_id in
    select id from public.care_reminders where status = 'active' and enabled
  loop
    v_n := v_n + public.care_generate_instances(v_id, v_from, v_to);
  end loop;
  return v_n;
end
$$;
revoke execute on function public.care_generate_tomorrow() from public, anon, authenticated;

-- ─── RPC ──────────────────────────────────────────────────────────────

-- 받는 사람이 수락(true)하거나 거절(false)한다. pending일 때만.
create or replace function public.respond_care_request(p_reminder_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  r public.care_reminders;
  v_prev text := coalesce(nullif(current_setting('app.care_rpc', true), ''), 'off');
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  select * into r from public.care_reminders where id = p_reminder_id for update;
  if not found or v_uid not in (r.sender_id, r.receiver_id) then
    raise exception using errcode = 'P0001', message = 'care_not_found';
  end if;
  if r.receiver_id <> v_uid then
    raise exception using errcode = 'P0001', message = 'care_not_receiver';
  end if;
  if r.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'care_not_pending';
  end if;
  -- null을 거절로 처리하면 앱 버그 하나로 요청이 조용히 거절되고 보호자에게 거절 푸시가 간다
  if p_accept is null then
    raise exception using errcode = '22004', message = 'p_accept is null';
  end if;

  perform set_config('app.care_rpc', 'on', true);
  update public.care_reminders
  set status = case when p_accept then 'active' else 'declined' end,
      responded_at = public.app_now()
  where id = r.id;
  perform set_config('app.care_rpc', v_prev, true);

  if p_accept then
    if r.enabled then
      perform public.care_generate_instances(
        r.id,
        public.app_now(),
        (date_trunc('day', public.app_now() at time zone 'Asia/Seoul') + interval '2 days') at time zone 'Asia/Seoul'
      );
    end if;
    perform public.care_notify(r.id, 'accepted');
  else
    perform public.care_notify(r.id, 'declined');
  end if;
end
$$;
revoke execute on function public.respond_care_request(uuid, boolean) from public, anon;
grant execute on function public.respond_care_request(uuid, boolean) to authenticated;

-- 받는 사람이 그만 받는다. active일 때만. 남은 인스턴스는 취소한다.
create or replace function public.stop_care_reminder(p_reminder_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  r public.care_reminders;
  v_prev text := coalesce(nullif(current_setting('app.care_rpc', true), ''), 'off');
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  select * into r from public.care_reminders where id = p_reminder_id for update;
  if not found or v_uid not in (r.sender_id, r.receiver_id) then
    raise exception using errcode = 'P0001', message = 'care_not_found';
  end if;
  if r.receiver_id <> v_uid then
    raise exception using errcode = 'P0001', message = 'care_not_receiver';
  end if;
  if r.status <> 'active' then
    raise exception using errcode = 'P0001', message = 'care_not_active';
  end if;

  perform set_config('app.care_rpc', 'on', true);
  update public.care_reminders set status = 'stopped_by_receiver' where id = r.id;
  perform set_config('app.care_rpc', v_prev, true);

  update public.care_reminder_instances set status = 'canceled'
  where reminder_id = r.id and status in ('pending', 'sending');
  perform public.care_notify(r.id, 'stopped');
end
$$;
revoke execute on function public.stop_care_reminder(uuid) from public, anon;
grant execute on function public.stop_care_reminder(uuid) to authenticated;

-- 보호자가 받는 사람을 바꾼다. 기존 알림은 ended, 같은 설정의 새 알림이 pending으로 만들어진다(요청 푸시는 insert 트리거가 보낸다).
create or replace function public.change_care_receiver(p_reminder_id uuid, p_receiver_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  r public.care_reminders;
  v_prev text := coalesce(nullif(current_setting('app.care_rpc', true), ''), 'off');
  v_new uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  select * into r from public.care_reminders where id = p_reminder_id for update;
  -- 보호자만 안다. 받는 사람·제3자에게는 없는 알림처럼 보인다.
  if not found or r.sender_id <> v_uid then
    raise exception using errcode = 'P0001', message = 'care_not_found';
  end if;
  -- 끝난 알림(declined 등)은 이력이라 덮어쓰지 않는다.
  if r.status not in ('pending', 'active') then
    raise exception using errcode = 'P0001', message = 'care_not_active';
  end if;
  -- 같은 사람으로 "바꾸기"는 아무것도 하지 않는다(수락을 의미 없이 초기화하고 요청 푸시를 다시 보내지 않게)
  if p_receiver_id = r.receiver_id then
    return r.id;
  end if;

  -- 새 알림을 먼저 만들어 검사(멤버, 자기 자신)에 걸리면 기존 알림은 그대로 둔다(예외로 전체 롤백).
  insert into public.care_reminders
    (group_id, sender_id, receiver_id, days, times, repeat_interval_min, max_repeats, message, enabled)
  values
    (r.group_id, v_uid, p_receiver_id, r.days, r.times, r.repeat_interval_min, r.max_repeats, r.message, r.enabled)
  returning id into v_new;

  perform set_config('app.care_rpc', 'on', true);
  update public.care_reminders set status = 'ended' where id = r.id;
  perform set_config('app.care_rpc', v_prev, true);

  update public.care_reminder_instances set status = 'canceled'
  where reminder_id = r.id and status in ('pending', 'sending');
  return v_new;
end
$$;
revoke execute on function public.change_care_receiver(uuid, uuid) from public, anon;
grant execute on function public.change_care_receiver(uuid, uuid) to authenticated;

-- ─── 수정 반영 트리거 ─────────────────────────────────────────────────

-- 보호자가 켜고 끄거나 요일·시각을 고친 뒤 인스턴스를 맞춘다. 간격·횟수·문구는 발송이 알림 행을 읽으므로 따로 할 일이 없다.
create or replace function public.care_reminders_after_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_to timestamptz := (date_trunc('day', public.app_now() at time zone 'Asia/Seoul') + interval '2 days') at time zone 'Asia/Seoul';
begin
  -- 꺼지면 아직 안 끝난 인스턴스를 모두 취소한다.
  if old.enabled and not new.enabled then
    update public.care_reminder_instances set status = 'canceled'
    where reminder_id = new.id and status in ('pending', 'sending');
  end if;

  if new.days is distinct from old.days
     or new.times is distinct from old.times
     or (new.enabled and not old.enabled) then
    -- 아직 보내지 않은 미래 인스턴스를 비운다. 취소된 것도 지우는 이유: unique(reminder_id, scheduled_at) 때문에 남겨 두면 같은 시각을 다시 만들 수 없다. 발송 중인 것은 그대로 둔다.
    delete from public.care_reminder_instances
    where reminder_id = new.id
      and status in ('pending', 'canceled')
      and sent_count = 0
      and scheduled_at > public.app_now();
    if new.status = 'active' and new.enabled then
      perform public.care_generate_instances(new.id, public.app_now(), v_to);
    end if;
  end if;
  return null;
end
$$;
revoke execute on function public.care_reminders_after_update() from public, anon, authenticated;

create trigger care_reminders_after_update
after update on public.care_reminders
for each row execute function public.care_reminders_after_update();
