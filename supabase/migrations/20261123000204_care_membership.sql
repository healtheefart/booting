-- 챙겨주기: 그룹 나가기·멤버 삭제 시 종료와 목록 RPC(07-care). CARE-R2, R7, R13, R14
-- 나간 사람이 sender나 receiver인 그 그룹의 pending·active 알림은 ended가 된다. 재입장해도 되살리지 않는다.
-- 종료는 이벤트(푸시)를 만들지 않는다. 상대에게는 이미 "나갔어요" 활동이 보인다.

-- ─── 종료 ─────────────────────────────────────────────────────────────

-- 그 그룹에서 그 사람이 sender·receiver인 pending·active 알림을 끝내고 인스턴스를 취소한다. 끝낸 알림 수를 돌려준다.
-- 트리거와 M5 delete-account가 함께 쓴다. 잠금 순서는 알림 → 인스턴스(care_dispatch_due와 교착하지 않게).
create or replace function public.end_care_for_member(p_group_id uuid, p_user_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_n int;
  v_prev text := coalesce(nullif(current_setting('app.care_rpc', true), ''), 'off');
begin
  select coalesce(array_agg(id order by id), '{}') into v_ids
  from (
    select id from public.care_reminders
    where group_id = p_group_id
      and p_user_id in (sender_id, receiver_id)
      and status in ('pending', 'active')
    order by id
    for update
  ) t;
  v_n := cardinality(v_ids);
  if v_n = 0 then
    return 0;
  end if;

  perform set_config('app.care_rpc', 'on', true);
  update public.care_reminders set status = 'ended' where id = any (v_ids);
  -- 다른 RPC 안에서 불릴 수도 있어 끄지 않고 들어올 때의 값으로 되돌린다
  perform set_config('app.care_rpc', v_prev, true);

  update public.care_reminder_instances set status = 'canceled'
  where reminder_id = any (v_ids) and status in ('pending', 'sending');
  return v_n;
end
$$;
revoke execute on function public.end_care_for_member(uuid, uuid) from public, anon, authenticated;

create or replace function public.group_members_care_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public.end_care_for_member(old.group_id, old.user_id);
  elsif old.left_at is null and new.left_at is not null then
    perform public.end_care_for_member(new.group_id, new.user_id);
  end if;
  return null;
end
$$;
revoke execute on function public.group_members_care_end() from public, anon, authenticated;

create trigger group_members_care_end_left
after update of left_at on public.group_members
for each row execute function public.group_members_care_end();

create trigger group_members_care_end_delete
after delete on public.group_members
for each row execute function public.group_members_care_end();

-- ─── 목록 RPC ─────────────────────────────────────────────────────────

-- 그 그룹에서 내가 보냈거나 받은 알림. today는 KST 오늘(달력 날짜) 인스턴스. may_not_receive는 보낸 쪽의 pending·active 알림에만(CARE-R13).
create or replace function public.care_list(p_group_id uuid)
returns table (
  reminder_id uuid,
  role text,
  sender_id uuid,
  receiver_id uuid,
  sender_nickname text,
  receiver_nickname text,
  days smallint[],
  times time[],
  repeat_interval_min int,
  max_repeats int,
  message text,
  status text,
  enabled boolean,
  today jsonb,
  may_not_receive boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_from timestamptz := date_trunc('day', public.app_now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  -- 현재 멤버 여부는 보지 않는다: 본인이 sender·receiver인 행만 나가므로, 나간 뒤에도 자기 ended 기록은 볼 수 있다.
  return query
  select
    r.id,
    case when r.sender_id = v_uid then 'sent' else 'received' end,
    r.sender_id,
    r.receiver_id,
    public.nickname_of(r.sender_id),
    public.nickname_of(r.receiver_id),
    r.days,
    r.times,
    r.repeat_interval_min,
    r.max_repeats,
    r.message,
    r.status,
    r.enabled,
    coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'instance_id', i.id,
                 'scheduled_at', i.scheduled_at,
                 'sent_count', i.sent_count,
                 'status', i.status)
               order by i.scheduled_at)
      from public.care_reminder_instances i
      where i.reminder_id = r.id
        and i.scheduled_at >= v_from
        and i.scheduled_at < v_from + interval '1 day'
    ), '[]'::jsonb),
    -- 끝난 알림(declined·stopped_by_receiver·ended)에는 안내가 의미 없어 null
    case when r.sender_id = v_uid and r.status in ('pending', 'active')
         then public.care_receiver_unreachable(r.receiver_id) else null end
  from public.care_reminders r
  where r.group_id = p_group_id
    and v_uid in (r.sender_id, r.receiver_id)
  order by case r.status when 'active' then 0 when 'pending' then 1 else 2 end, r.created_at desc, r.id;
end
$$;
revoke execute on function public.care_list(uuid) from public, anon;
grant execute on function public.care_list(uuid) to authenticated;
