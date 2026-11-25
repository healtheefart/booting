-- 끝난 챌린지는 참여를 취소할 수 없다(CHL-R17, 사용자 결정 2026-11-25).
-- 끝남 = 지금 day_key > end_date. 끝난 뒤의 기록 보존·집계가 흔들리지 않게 참여 행을 지우지 못하게 한다.
create or replace function public.leave_challenge(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_end date;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  select c.end_date into v_end from public.challenges c where c.id = p_challenge_id;
  if v_end is not null and public.current_day_key() > v_end then
    raise exception using errcode = 'P0001', message = 'challenge_ended';
  end if;
  delete from public.challenge_participants where challenge_id = p_challenge_id and user_id = v_uid;
end
$$;
revoke execute on function public.leave_challenge(uuid) from public, anon;
grant execute on function public.leave_challenge(uuid) to authenticated;
