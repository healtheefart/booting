-- 챌린지 랭킹에서 내가 차단한 사용자의 행만 뺀다. RANK-R10, SOC-R12 (M5 Task 14 Step 6)
-- 0410 정의에서 바뀐 것은 바깥 쿼리뿐이다. rank()는 안쪽에서 전체 참여자로 먼저 매기고(공동 순위·빠진 번호 유지),
-- 바깥에서 is_blocked_by_me(user_id)인 행만 뺀다. 차단은 한 방향이라 차단당한 사람과 제3자의 결과는 그대로다.
-- security definer여도 is_blocked_by_me는 호출자(auth.uid()) 기준이다. 숫자 계산(progress_row 등)은 0414 이후 정의를 그대로 쓴다.
create or replace function public.challenge_ranking(p_challenge_id uuid)
returns table (
  user_id uuid,
  rank int,
  days int,
  streak int,
  rate numeric,
  total numeric,
  spent numeric,
  remaining numeric,
  remaining_ratio numeric,
  over_budget boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with c as (
    select ch.id, ch.type, ch.budget_amount
    from public.challenges ch
    where ch.id = p_challenge_id
      and ch.ranking_enabled
      and public.is_group_member(ch.group_id)
  ),
  base as (
    select cp.user_id, cp.joined_at, c.type,
           pr.days, pr.streak, pr.rate, pr.total, pr.spent, pr.remaining,
           case when c.type = 'budget' then
             case when c.budget_amount = 0 then 0 else pr.remaining / c.budget_amount end
           end as remaining_ratio,
           (c.type = 'budget' and pr.spent > c.budget_amount) as over
    from c
    join public.challenge_participants cp on cp.challenge_id = c.id
    cross join lateral public.progress_row(c.id, cp.user_id) pr
  )
  select r.user_id, r.rank, r.days, r.streak, r.rate, r.total, r.spent, r.remaining, r.remaining_ratio, r.over_budget
  from (
    select b.user_id,
           (rank() over (
              order by
                b.over asc,
                case when not b.over then
                  case b.type when 'proof' then b.rate when 'accumulate' then b.total when 'budget' then b.remaining_ratio end
                end desc nulls last,
                case b.type when 'proof' then b.streak end desc nulls last,
                case when b.over then -b.remaining end asc nulls last
           ))::int as rank,
           b.days, b.streak, b.rate, b.total, b.spent, b.remaining, b.remaining_ratio,
           b.over as over_budget, b.joined_at
    from base b
  ) r
  where not public.is_blocked_by_me(r.user_id)
  order by r.rank, r.joined_at, r.user_id
$$;
revoke execute on function public.challenge_ranking(uuid) from public, anon;
grant execute on function public.challenge_ranking(uuid) to authenticated;
