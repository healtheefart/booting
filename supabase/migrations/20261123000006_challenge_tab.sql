-- 챌린지 탭 카드 데이터(11-challenge-tab). CTAB-R2, R3, R4
-- 내가 현재 참여자이고 현재 그룹 멤버이며 아직 끝나지 않은(end_date >= 오늘 day_key) 챌린지. 시작 전 포함.
-- security invoker: challenges·groups·records RLS와 내 참여 행(본인만 읽음)을 그대로 따른다.

create or replace function public.my_challenge_cards()
returns table (
  challenge_id uuid, group_id uuid, group_name text, type text, title text, custom_title text, icon text,
  start_date date, end_date date, goal_value numeric, budget_amount numeric, record_limit jsonb,
  days int, streak int, rate numeric, spent numeric, remaining numeric, total numeric,
  today_count int, today_amount numeric, today_records jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.group_id, g.name, c.type, c.title, cp.custom_title, c.icon,
         c.start_date, c.end_date, c.goal_value, c.budget_amount, c.record_limit,
         pr.days, pr.streak, pr.rate, pr.spent, pr.remaining, pr.total,
         t.today_count, t.today_amount, t.today_records
  from public.challenge_participants cp
  join public.challenges c on c.id = cp.challenge_id
  join public.groups g on g.id = c.group_id
  cross join lateral public.progress_row(c.id, cp.user_id) pr
  cross join lateral (
    select
      (select count(*)::int from public.records r
        where r.challenge_id = c.id and r.user_id = cp.user_id and r.day_key = public.current_day_key()) as today_count,
      -- 오늘 집계 항목 합계(예산형: 오늘 쓴 금액, 누적형: 오늘 쌓은 값). 인증형은 null
      case when c.metric_field_id is not null and c.type <> 'proof' then
        (select coalesce(sum((r."values" ->> f.key)::numeric), 0)
           from public.records r
           join public.challenge_fields f on f.id = c.metric_field_id
          where r.challenge_id = c.id and r.user_id = cp.user_id and r.day_key = public.current_day_key())
      end as today_amount,
      -- nextRecordAt 입력. 오늘 기록 + 최근 24시간 기록(interval 제한이 새벽 4시를 넘을 때 필요)
      (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'captured_at', r.captured_at, 'day_key', r.day_key) order by r.captured_at), '[]'::jsonb)
         from public.records r
        where r.challenge_id = c.id and r.user_id = cp.user_id
          and (r.day_key = public.current_day_key() or r.captured_at > public.app_now() - interval '24 hours')) as today_records
  ) t
  where cp.user_id = auth.uid()
    and public.is_group_member(c.group_id)
    and c.end_date >= public.current_day_key()
  order by c.end_date, c.id
$$;
revoke execute on function public.my_challenge_cards() from public, anon;
grant execute on function public.my_challenge_cards() to authenticated;
