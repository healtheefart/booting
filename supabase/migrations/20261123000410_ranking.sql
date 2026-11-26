-- 챌린지 랭킹. RANK-R1~R9, R11 (M5 Task 14)
-- 차단한 사람 제외(RANK-R10)는 차단 기능(blocks)이 들어올 때 이 함수의 바깥 쿼리에 더한다.
--
-- 개인 통계는 기존 challenge_progress를 그대로 쓴다. 이 RPC는 순위를 매겨 돌려준다.
-- security definer: records RLS와 상관없이 전체 참여자로 순위를 매긴다. 대신 첫 조건에서 그룹 멤버인지 확인하고
-- user_id와 숫자만 돌려준다(custom_title 등 개인 값은 돌려주지 않는다).
-- 참여를 취소한 사람은 challenge_participants 행이 없어서 빠진다. 기록은 남는다.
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
         b.over as over_budget
  from base b
  order by 2, b.joined_at, b.user_id
$$;
revoke execute on function public.challenge_ranking(uuid) from public, anon;
grant execute on function public.challenge_ranking(uuid) to authenticated;
