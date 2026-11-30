-- 챙겨주기: 같은 사람에게 하루 보내기 횟수(07-care CARE-R20, 사용자 결정 2026-11-26).
-- 같은 보호자→같은 받는 사람은 하루(KST 새벽 4시~다음 날 새벽 4시)에 10번까지만 새로 보낸다.
-- 10분 간격(CARE-R19)만으로는 하루 100번 넘게 보낼 수 있어 상한을 둔다. send_care를 다시 정의한다
-- (206의 정의에서 바꾼 것은 이 검사뿐이다). 세기는 206의 (sender_id, receiver_id, created_at desc) 인덱스를 쓴다.

-- 보내기(CARE-R1, R2, R9, R13, R16, R19, R20).
create or replace function public.send_care(
  p_group_id uuid,
  p_receiver_id uuid,
  p_message text,
  p_emoji text,
  p_repeat_interval_min int,
  p_max_repeats int
)
returns table (reminder_id uuid, may_not_receive boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'care_not_member';
  end if;
  -- 같은 (보호자, 받는 사람) 쌍의 보내기끼리 줄 세운다(그룹과 상관없음, CARE-R16). 잠금 순서는 늘 쌍 → 그룹 키다.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('care-pair:' || p_receiver_id::text || ':' || v_uid::text, 0)
  );
  -- 동시에 일어나는 그만 받기(stop_care_from)와 줄 세운다: 같은 (그룹, 받는 사람, 보호자) 키의 트랜잭션 잠금.
  -- 잠금을 얻은 뒤의 문은 먼저 커밋된 care_stops를 본다(코드 리뷰 2026-11-25).
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('care:' || p_group_id::text || ':' || p_receiver_id::text || ':' || v_uid::text, 0)
  );
  -- 동시에 일어나는 그룹 나가기(left_at 갱신·행 삭제)와 줄 세운다: 두 멤버 행을 for share로 잠가,
  -- 나가기가 먼저면 아래 멤버 검사에서 걸리고, 보내기가 먼저면 나가기 트리거(end_care_for_member)가 이 행을 본다.
  perform 1 from public.group_members m
  where m.group_id = p_group_id and m.user_id in (v_uid, p_receiver_id) and m.left_at is null
  for share;
  if not public.is_active_member(p_group_id, v_uid)
     or not public.is_active_member(p_group_id, p_receiver_id) then
    raise exception using errcode = 'P0001', message = 'care_not_member';
  end if;
  if p_receiver_id = v_uid then
    raise exception using errcode = 'P0001', message = 'care_self_receiver';
  end if;
  if exists (
    select 1 from public.care_stops s
    where s.group_id = p_group_id and s.receiver_id = p_receiver_id and s.sender_id = v_uid
  ) then
    raise exception using errcode = 'P0001', message = 'care_stopped';
  end if;
  if exists (
    select 1 from public.care_reminders c
    where c.sender_id = v_uid and c.receiver_id = p_receiver_id and c.status = 'sending'
  ) then
    raise exception using errcode = 'P0001', message = 'care_already_sending';
  end if;
  -- 같은 사람에게는 10분에 1번만 새로 보낸다(앞의 것이 끝났거나 취소됐어도, 그룹과 상관없이, CARE-R19, #65).
  -- 위의 쌍 잠금 아래에서 읽으므로 동시에 두 번 보내도 둘 다 통과하지 못한다.
  if exists (
    select 1 from public.care_reminders c
    where c.sender_id = v_uid and c.receiver_id = p_receiver_id
      and c.created_at > public.app_now() - interval '10 minutes'
  ) then
    raise exception using errcode = 'P0001', message = 'care_too_soon';
  end if;
  -- 같은 사람에게는 하루(KST 새벽 4시 기준, core-beliefs 12)에 10번까지만 새로 보낸다
  -- (끝난 것·취소한 것 포함, 그룹과 상관없이, CARE-R20). 위의 쌍 잠금 아래에서 세므로 동시에 보내도 넘지 않는다.
  if (
    select count(*) from public.care_reminders c
    where c.sender_id = v_uid and c.receiver_id = p_receiver_id
      and c.created_at >= ((public.current_day_key()::timestamp + interval '4 hours') at time zone 'Asia/Seoul')
  ) >= 10 then
    raise exception using errcode = 'P0001', message = 'care_daily_limit';
  end if;

  insert into public.care_reminders
    (group_id, sender_id, receiver_id, message, emoji, repeat_interval_min, max_repeats,
     sent_count, last_sent_at, status, created_at)
  values
    (p_group_id, v_uid, p_receiver_id, p_message, nullif(btrim(p_emoji), ''), p_repeat_interval_min, p_max_repeats,
     1, public.app_now(), 'sending', public.app_now())
  returning id into v_id;

  perform public.care_push_round(v_id);

  return query select v_id, public.care_receiver_unreachable(p_receiver_id);
end
$$;
revoke execute on function public.send_care(uuid, uuid, text, text, int, int) from public, anon;
grant execute on function public.send_care(uuid, uuid, text, text, int, int) to authenticated;
