-- 푸시 재시도: 티켓 일시 오류는 그 기기만 다시 보내고, 시도 10번이면 포기한다(#87, ADR-0029). CHAT-R8
-- 사람 결정(M5 Task 19, 권장안 A): 티켓 단위 일시 오류(MessageRateExceeded)도 그 기기만 다시 보내고, attempts 10번(cron 1분 간격,
-- 약 10분) 넘게 실패하면 포기한다. 포기한 행은 claim 때 찍힌 sent_at을 그대로 두어 기존 정리 규칙(보통 1일,
-- media_expiring 40일)으로 지운다. 매달 1일 만료 예고가 10분 넘는 장애와 겹치면 그달은 빠지는 것을 감수한다.

-- 시도 횟수. claim_push_batch가 행을 잡을 때마다 1 올린다.
alter table public.push_outbox add column attempts int not null default 0;
-- 티켓 일시 오류로 다시 보낼 기기 토큰. null이면 받는 사람의 모든 기기(처음 보낼 때).
-- push_tokens에 이미 있는 값의 복사본이고, 행과 함께 기존 정리 규칙으로 지워진다(새 보관 기간 없음).
-- send-push는 이 토큰 가운데 지금도 push_tokens에 있는 기기에만 보낸다(그사이 로그아웃한 기기에는 안 감).
alter table public.push_outbox add column target_tokens text[] null;

-- 반환 모양이 바뀌므로(target_tokens) drop 후 다시 만든다. 본문은 0201 정의와 같고,
-- 잡을 때 attempts를 1 올리는 것과 target_tokens를 돌려주는 것만 더했다.
drop function public.claim_push_batch();
create function public.claim_push_batch()
returns table (
  user_id uuid,
  title text,
  body text,
  data jsonb,
  thread_id text,
  category_id text,
  target_tokens text[],
  outbox_ids bigint[]
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_now timestamptz := public.app_now();
begin
  -- 동시 호출을 줄 세운다(skip locked와 함께 같은 행이 두 호출에 나가지 않게 한다).
  perform pg_advisory_xact_lock(hashtext('claim_push_batch'));

  -- 보낸 행과 포기한 행(sent_at이 찍힌 채 남음)을 같은 규칙으로 지운다.
  delete from public.push_outbox o
  where o.sent_at is not null
    and o.sent_at < v_now - case when o.kind = 'media_expiring' then interval '40 days' else interval '1 day' end;

  return query
  with pending as materialized (
    select o.id
    from public.push_outbox o
    where o.sent_at is null
    order by o.id
    for update skip locked
  ),
  marked as (
    update public.push_outbox o set sent_at = v_now, attempts = o.attempts + 1
    from pending p
    where o.id = p.id
    returning o.id, o.user_id, o.title, o.body, o.data, o.thread_id, o.category_id, o.target_tokens
  )
  select m.user_id, m.title, m.body, m.data, m.thread_id, m.category_id, m.target_tokens, array[m.id]
  from marked m
  order by m.id;
end
$$;
-- drop 후 다시 만들면 기본 권한이 되살아나므로 다시 회수한다
revoke execute on function public.claim_push_batch() from public, anon, authenticated;
grant execute on function public.claim_push_batch() to service_role;

-- Expo 묶음 일시 오류(5xx·429·네트워크)로 못 보낸 행을 되돌린다. 다음 claim에서 다시 나온다.
-- 이미 10번 시도한 행은 되돌리지 않는다(포기, sent_at 유지). target_tokens는 그대로 둔다(받은 기기에 또 가지 않음).
create or replace function public.unclaim_push(p_ids bigint[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.push_outbox set sent_at = null
  where id = any (p_ids) and sent_at is not null and attempts < 10
$$;
revoke execute on function public.unclaim_push(bigint[]) from public, anon, authenticated;
grant execute on function public.unclaim_push(bigint[]) to service_role;

-- 티켓 일시 오류가 난 기기만 다시 보내게 되돌린다. p_ids[i]와 p_tokens[i]가 한 짝(행, 기기)이다.
-- 행마다 그 행에 짝지어진 토큰만 target_tokens로 둔다. 이미 10번 시도한 행은 되돌리지 않는다(포기).
create or replace function public.retry_push_devices(p_ids bigint[], p_tokens text[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.push_outbox o
  set sent_at = null, target_tokens = t.tokens
  from (
    select x.id, array_agg(distinct x.token order by x.token) as tokens
    from unnest(p_ids, p_tokens) as x (id, token)
    where x.id is not null and x.token is not null
    group by x.id
  ) t
  where o.id = t.id and o.sent_at is not null and o.attempts < 10
$$;
revoke execute on function public.retry_push_devices(bigint[], text[]) from public, anon, authenticated;
grant execute on function public.retry_push_devices(bigint[], text[]) to service_role;
