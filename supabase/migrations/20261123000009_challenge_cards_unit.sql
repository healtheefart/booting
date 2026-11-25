-- 챌린지 탭 카드에 집계 항목 단위를 더한다(#59, CTAB-R3). 상세와 같은 진행률 표기("30 / 100 km")를 위해.
-- 반환 열이 바뀌어 create or replace로는 안 되므로 지우고 다시 만든다. 나머지는 20261123000006과 같다.
drop function if exists public.my_challenge_cards();

create or replace function public.my_challenge_cards()
returns table (
  challenge_id uuid, group_id uuid, group_name text, type text, title text, custom_title text, icon text,
  start_date date, end_date date, goal_value numeric, budget_amount numeric, record_limit jsonb,
  days int, streak int, rate numeric, spent numeric, remaining numeric, total numeric,
  today_count int, today_amount numeric, today_records jsonb, unit text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.group_id, g.name, c.type, c.title, cp.custom_title, c.icon,
         c.start_date, c.end_date, c.goal_value, c.budget_amount, c.record_limit,
         pr.days, pr.streak, pr.rate, pr.spent, pr.remaining, pr.total,
         t.today_count, t.today_amount, t.today_records,
         -- 집계 항목 단위(예산형·누적형). 집계 항목이나 단위가 없으면 null
         (select f.unit from public.challenge_fields f where f.id = c.metric_field_id) as unit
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
