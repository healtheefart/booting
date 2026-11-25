-- 챙겨주기: 그룹 나가기·멤버 삭제 시 멈춤과 목록 RPC(07-care, ADR-0021). CARE-R7, R14, R15
-- 나간 사람이 보호자나 받는 사람인 그 그룹의 sending 챙겨주기는 canceled가 된다. 재입장해도 되살리지 않는다.
-- 멈춤은 통보(푸시)를 만들지 않는다. 상대에게는 이미 "나갔어요" 활동이 보인다.

-- ─── 멈춤 ─────────────────────────────────────────────────────────────

-- 그 그룹에서 그 사람이 보호자·받는 사람인 sending 챙겨주기를 canceled로 바꾸고 개수를 돌려준다.
-- 트리거와 M5 delete-account가 함께 쓴다.
create or replace function public.end_care_for_member(p_group_id uuid, p_user_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  update public.care_reminders
  set status = 'canceled'
  where group_id = p_group_id
    and p_user_id in (sender_id, receiver_id)
    and status = 'sending';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke execute on function public.end_care_for_member(uuid, uuid) from public, anon, authenticated;

-- leave_group은 행을 지우지 않고 left_at을 채운다. 그래서 left_at update(나가기·내보내기)와 delete(탈퇴 등) 둘 다에 건다.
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

-- 그 그룹에서 내가 보냈거나 받은 챙겨주기를 최근 것부터(CARE-R7). 호출자는 그 그룹 현재 멤버여야 한다.
create or replace function public.care_list(p_group_id uuid, p_limit int default 50)
returns table (
  reminder_id uuid,
  role text,
  sender_id uuid,
  receiver_id uuid,
  sender_nickname text,
  receiver_nickname text,
  message text,
  emoji text,
  repeat_interval_min int,
  max_repeats int,
  sent_count int,
  status text,
  created_at timestamptz,
  acknowledged_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  if v_uid is null or not public.is_active_member(p_group_id, v_uid) then
    raise exception using errcode = 'P0001', message = 'care_not_member';
  end if;

  return query
  select
    r.id,
    case when r.sender_id = v_uid then 'sent' else 'received' end,
    r.sender_id,
    r.receiver_id,
    public.nickname_of(r.sender_id),
    public.nickname_of(r.receiver_id),
    r.message,
    r.emoji,
    r.repeat_interval_min,
    r.max_repeats,
    r.sent_count,
    r.status,
    r.created_at,
    r.acknowledged_at
  from public.care_reminders r
  where r.group_id = p_group_id
    and v_uid in (r.sender_id, r.receiver_id)
  order by r.created_at desc, r.id
  limit v_limit;
end
$$;
revoke execute on function public.care_list(uuid, int) from public, anon;
grant execute on function public.care_list(uuid, int) to authenticated;
