-- 신고·자동 숨김·운영자 알림(08-social, M5 Task 6, ADR-0013). SOC-R4, R5, R14
-- 신고한 기록·댓글·메시지는 신고한 사람에게 바로, 계속 숨긴다(결정 #20). 사용자 신고는 숨기지 않고 저장·운영자 알림만 한다.
-- 같은 대상을 서로 다른 3명이 신고하면 hidden_contents에 넣어 그룹 전체에서 숨긴다(SOC-R14).
-- 숨김은 records·comments·messages select 정책에서 거른다. 20261123000413의 차단 조건은 그대로 둔다.
-- 숨김은 콘텐츠 보기만 막는다. 콘텐츠 주인은 자기 것을 계속 보고, 진행률·연속 기록·랭킹·기록 제한 숫자는 그대로 센다
-- (2026-12-01 결정, ADR-0013 덧붙임). 숫자에서 빠지는 것은 운영자가 콘텐츠를 지웠을 때뿐이다.
-- 신고 기록은 그룹이 지워져도 남기고(group_id만 비움) 1년 뒤 purge_old_reports(pg_cron)가 지운다(2026-12-01 결정, ADR-0028).
-- 운영자 알림: 신고가 들어오면 트리거가 pg_net으로 Edge Function notify-operator를 깨운다(결정 #21).
--   notify-operator는 시크릿 OPERATOR_USER_ID의 push_outbox 행을 넣고, push_outbox 트리거·cron이 send-push로 보낸다.
-- 이미 적용된 마이그레이션은 고치지 않고 여기서 정책·함수를 다시 만든다.

-- ─── 표 ───────────────────────────────────────────────────────────────

-- 신고. 같은 사람이 같은 대상을 두 번 신고해도 한 번으로 센다. 넣기는 report_content RPC로만.
-- group_id: 대상이 속한 그룹(사용자 신고는 null). 그룹이 지워지면 비우고 신고 기록은 남긴다(ADR-0028).
-- target_author_id: 대상 콘텐츠의 작성자(사용자 신고는 대상 자신). 그룹이 지워진 뒤에도 반복 신고 대상자를 찾는다.
--   작성자가 탈퇴하면 비운다. 신고한 사람이 탈퇴하면 그 사람의 신고는 지운다(SOC-R13).
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('record', 'comment', 'message', 'user')),
  target_id uuid not null,
  target_author_id uuid null references public.profiles (id) on delete set null,
  group_id uuid null references public.groups (id) on delete set null,
  reason text not null check (reason in ('spam', 'abuse', 'sexual', 'violence', 'other')),
  detail text null check (char_length(detail) <= 200),
  created_at timestamptz not null default public.app_now(),
  -- 운영자 푸시가 push_outbox에 들어간 시각(enqueue_operator_notice). null이면 retry_operator_notices가 다시 깨운다(#194).
  notified_at timestamptz null,
  -- 운영자 알림을 마지막으로 깨운 시각(첫 깨우기는 report_content, 그 뒤는 retry_operator_notices). 재알림 순서·간격에 쓴다.
  last_notify_attempt_at timestamptz null,
  constraint reports_once unique (reporter_id, target_type, target_id),
  -- 기타는 사유를 직접 적는다(SOC-R5). detail이 null이어도 통과하지 않게 coalesce한다.
  constraint reports_other_detail_check check (reason <> 'other' or char_length(btrim(coalesce(detail, ''))) >= 1)
);
alter table public.reports enable row level security;
create index reports_target_idx on public.reports (target_type, target_id);
create index reports_group_idx on public.reports (group_id) where group_id is not null;
create index reports_target_author_idx on public.reports (target_author_id) where target_author_id is not null;
create index reports_created_at_idx on public.reports (created_at);
create index reports_unnotified_idx on public.reports (last_notify_attempt_at nulls first, created_at)
  where notified_at is null;

-- 본인이 낸 신고만 본다. 운영자는 service_role(Supabase 대시보드)로 본다.
create policy reports_select on public.reports
for select to authenticated
using (reporter_id = (select auth.uid()));

revoke all on public.reports from anon;
revoke insert, update, delete on public.reports from authenticated;

-- 내가 숨긴 것(SOC-R5, 2026-12-01 결정). 신고한 사람·대상 종류·대상 id만 둔다(사유·내용 없음).
-- reports는 1년 뒤 purge_old_reports가 지우지만 이 목록은 남아 신고한 사람에게 계속 숨긴다. 사용자 신고는 넣지 않는다.
-- 신고한 사람이 탈퇴하면 함께 지운다(on delete cascade). 넣기는 report_content RPC로만, 앱은 본인 행 select만.
create table public.report_hides (
  user_id uuid not null references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('record', 'comment', 'message')),
  target_id uuid not null,
  created_at timestamptz not null default public.app_now(),
  primary key (user_id, target_type, target_id)
);
alter table public.report_hides enable row level security;

create policy report_hides_select on public.report_hides
for select to authenticated
using (user_id = (select auth.uid()));

revoke all on public.report_hides from anon;
revoke insert, update, delete on public.report_hides from authenticated;

-- 그룹 전체에서 숨긴 콘텐츠(SOC-R14). 앱은 읽지도 쓰지도 못한다. 운영자가 행을 지우면 다시 보인다.
-- 접근은 service_role과 security definer 함수(is_hidden_for_me, reports_after_insert)만 한다(000106 방식).
create table public.hidden_contents (
  target_type text not null check (target_type in ('record', 'comment', 'message')),
  target_id uuid not null,
  hidden_at timestamptz not null default public.app_now(),
  reason text not null,
  primary key (target_type, target_id)
);
alter table public.hidden_contents enable row level security;
revoke all on public.hidden_contents from public, anon, authenticated;

create policy hidden_contents_deny_all on public.hidden_contents
  for all to anon, authenticated using (false) with check (false);

-- ─── 판정 함수 ────────────────────────────────────────────────────────

-- 이 콘텐츠를 나에게서 숨기는가: 그룹 전체 숨김(hidden_contents)이거나 내가 숨겼다(report_hides, SOC-R5, R14).
-- "내가 숨김"은 reports가 아니라 report_hides로 본다(신고 기록이 1년 뒤 지워져도 계속 숨김).
-- RLS 정책이 쓴다. hidden_contents를 읽어야 해서 definer다. 참·거짓만 돌려준다.
create or replace function public.is_hidden_for_me(p_type text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and p_id is not null and (
    exists (
      select 1 from public.hidden_contents h
      where h.target_type = p_type and h.target_id = p_id
    )
    or exists (
      select 1 from public.report_hides rh
      where rh.user_id = auth.uid() and rh.target_type = p_type and rh.target_id = p_id
    )
  )
$$;
revoke execute on function public.is_hidden_for_me(text, uuid) from public, anon;
grant execute on function public.is_hidden_for_me(text, uuid) to authenticated;

-- ─── 운영자 알림 깨우기 ───────────────────────────────────────────────
-- pg_net과 Vault가 있을 때만(호스팅) notify-operator를 부른다. PGlite·로컬에는 없으니 아무것도 하지 않는다
-- (kick_send_push·kick_purge_storage와 같은 방식). URL·비밀은 Vault(notify_operator_url, notify_operator_secret).
-- 본문에는 신고 id만 넣는다(detail·닉네임·영상 경로 없음). 깨우기에 실패해도 신고는 막지 않는다. 로그에 URL·비밀을 남기지 않는다.
create or replace function public.kick_notify_operator(p_report_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (
    select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'net' and p.proname = 'http_post'
  ) or to_regclass('vault.decrypted_secrets') is null then
    return;
  end if;

  begin
    execute $q$
      select (select decrypted_secret from vault.decrypted_secrets where name = 'notify_operator_url'),
             (select decrypted_secret from vault.decrypted_secrets where name = 'notify_operator_secret')
    $q$ into v_url, v_secret;
    if v_url is null or v_secret is null then
      return;
    end if;
    execute 'select net.http_post(url := $1, body := $2, headers := $3)'
    using v_url,
          jsonb_build_object('report_id', p_report_id),
          jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret);
  exception when others then
    raise warning 'kick_notify_operator failed: %', sqlstate;
  end;
end
$$;
revoke execute on function public.kick_notify_operator(uuid) from public, anon, authenticated;
grant execute on function public.kick_notify_operator(uuid) to service_role;

-- 신고가 들어오면: 사용자가 아닌 대상을 서로 다른 3명 이상이 신고했으면 그룹 전체에서 숨기고(SOC-R14),
-- 운영자 알림을 깨운다. 같은 대상의 동시 신고는 report_content가 advisory lock으로 줄 세운다(3명째를 놓치지 않게).
-- 운영자가 숨김을 풀었다가(행 삭제) 신고가 더 오면 다시 숨긴다. 이미 있으면 그대로 둔다.
create or replace function public.reports_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.target_type <> 'user' and (
    select count(distinct r.reporter_id) from public.reports r
    where r.target_type = new.target_type and r.target_id = new.target_id
  ) >= 3 then
    insert into public.hidden_contents (target_type, target_id, hidden_at, reason)
    values (new.target_type, new.target_id, public.app_now(), 'auto_report')
    on conflict (target_type, target_id) do nothing;
  end if;
  perform public.kick_notify_operator(new.id);
  return null;
end
$$;
revoke execute on function public.reports_after_insert() from public, anon, authenticated;

create trigger reports_after_insert
after insert on public.reports
for each row execute function public.reports_after_insert();

-- ─── RPC ──────────────────────────────────────────────────────────────

-- 신고한다(SOC-R5). 대상이 속한 그룹의 현재 멤버만(SOC-R4, 사용자는 지금 같은 그룹에 있어야 한다).
-- 없는 대상도 not_member(존재 여부를 알려 주지 않는다). 같은 사람의 두 번째 신고는 아무것도 하지 않는다.
-- detail은 앞뒤 공백을 지워 저장한다. 기타는 1~200자, 다른 사유도 200자를 넘으면 invalid_report.
create or replace function public.report_content(p_target_type text, p_target_id uuid, p_reason text, p_detail text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_detail text := nullif(pg_catalog.btrim(p_detail), '');
  v_group uuid;
  v_author uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_target_type is null or p_target_type not in ('record', 'comment', 'message', 'user')
     or p_target_id is null
     or p_reason is null or p_reason not in ('spam', 'abuse', 'sexual', 'violence', 'other')
     or char_length(v_detail) > 200
     or (p_reason = 'other' and v_detail is null)
     or (p_target_type = 'user' and p_target_id = v_uid) then
    raise exception using errcode = 'P0001', message = 'invalid_report';
  end if;

  if p_target_type = 'user' then
    if not public.shares_group_with(p_target_id) then
      raise exception using errcode = 'P0001', message = 'not_member';
    end if;
    v_group := null;
    v_author := p_target_id;
  else
    if p_target_type = 'record' then
      select public.group_of_challenge(r.challenge_id), r.user_id into v_group, v_author
      from public.records r where r.id = p_target_id;
    elsif p_target_type = 'comment' then
      select c.group_id, c.user_id into v_group, v_author from public.comments c where c.id = p_target_id;
    else
      select m.group_id, m.sender_id into v_group, v_author from public.messages m where m.id = p_target_id;
    end if;
    if v_group is null or not public.is_group_member(v_group) then
      raise exception using errcode = 'P0001', message = 'not_member';
    end if;
  end if;

  -- 같은 대상의 동시 신고를 줄 세운다(트리거의 신고자 수 세기가 앞선 신고를 보게).
  perform pg_advisory_xact_lock(hashtext('report:' || p_target_type || ':' || p_target_id::text));

  -- 트리거(reports_after_insert)가 곧바로 운영자 알림을 깨우므로 그 시각을 첫 시도로 찍는다
  insert into public.reports (
    reporter_id, target_type, target_id, target_author_id, group_id, reason, detail, created_at, last_notify_attempt_at
  )
  values (
    v_uid, p_target_type, p_target_id, v_author, v_group, p_reason, v_detail, public.app_now(), public.app_now()
  )
  on conflict (reporter_id, target_type, target_id) do nothing;

  -- 기록·댓글·메시지는 신고한 사람에게 계속 숨긴다(사용자 신고는 숨기지 않는다, 결정 #20).
  if p_target_type <> 'user' then
    insert into public.report_hides (user_id, target_type, target_id, created_at)
    values (v_uid, p_target_type, p_target_id, public.app_now())
    on conflict (user_id, target_type, target_id) do nothing;
  end if;
end
$$;
revoke execute on function public.report_content(text, uuid, text, text) from public, anon;
grant execute on function public.report_content(text, uuid, text, text) to authenticated;

-- ─── 운영자 푸시 ──────────────────────────────────────────────────────
-- notify-operator(service_role)가 운영자 행을 넣는다. 받는 사람·문구는 Edge Function이 정한다(OPERATOR_USER_ID).
alter table public.push_outbox drop constraint push_outbox_kind_check;
alter table public.push_outbox add constraint push_outbox_kind_check
  check (kind in ('chat', 'activity', 'nudge', 'media_expiring', 'care_reminder', 'care_status', 'report'));

-- ─── 조회 거르기 ──────────────────────────────────────────────────────

-- 기록: 같은 그룹 멤버(REC-R11) + 내가 차단한 사람 제외(SOC-R6, R12, 0413) + 숨김 제외(SOC-R5, R14, 주인 본인은 봄).
-- day_reel은 invoker라 따라온다(하루 영상 클립은 콘텐츠라 남에게 숨김). 숫자(progress_row·challenge_streak)는 아래에서 따로 센다.
drop policy records_select on public.records;
create policy records_select on public.records
for select to authenticated
using (
  public.is_group_member(public.group_of_challenge(challenge_id))
  and not public.is_blocked_by_me(user_id)
  and (user_id = (select auth.uid()) or not public.is_hidden_for_me('record', id))
);

-- 댓글: 지운 댓글, 내가 차단한 사람의 댓글(0413), 숨긴 댓글(작성자 본인은 봄)은 보이지 않는다.
drop policy comments_select on public.comments;
create policy comments_select on public.comments
for select to authenticated
using (
  public.is_group_member(group_id)
  and deleted_at is null
  and not public.is_blocked_by_me(user_id)
  and (user_id = (select auth.uid()) or not public.is_hidden_for_me('comment', id))
);

-- 메시지: 같은 그룹 멤버(20261123000003) + 숨긴 메시지 제외. view chat_messages(security_invoker)와 Realtime도 따른다.
-- 차단은 행을 빼지 않는다(ADR-0013, chat_messages.is_blocked_sender). 신고 숨김만 행을 뺀다.
drop policy messages_select on public.messages;
create policy messages_select on public.messages
for select to authenticated
using (
  public.is_group_member(group_id)
  and (sender_id = (select auth.uid()) or not public.is_hidden_for_me('message', id))
);

-- ─── 숫자는 숨김과 상관없이 센다(2026-12-01 결정) ─────────────────────
-- progress_row·challenge_streak는 invoker라 records RLS(숨김 포함)를 따른다. 숫자만 숨김을 피하려고
-- countable_records(definer)를 records RLS 결과와 합친다(union, 같은 기록은 한 번).
--   - authenticated가 부를 때(challenge_progress, my_challenge_cards): 합집합 = 같은 그룹 멤버 + 내가 차단하지 않은 사람의 기록 전부.
--     숨김만 빠지지 않고 차단 동작(0413)은 그대로다.
--   - challenge_ranking(definer)이 부를 때: records 쪽이 이미 전체라 결과가 이전과 같다(차단 제외는 0417 몫).
-- progress_row를 definer로 바꾸지 않은 이유: definer 안의 auth.uid() 차단 판정이 랭킹 숫자까지 바꾸기 때문이다.
-- countable_records는 중복 제거 키·day_key·집계 숫자만 돌려준다. 기록 id는 돌려주지 않는다
-- (Storage 경로가 {group}/{challenge}/{record}.mp4라 id로 숨긴 영상 경로를 짐작할 수 있다). 키는 md5(id)이고
-- 아래 union의 records 쪽도 같은 키를 써서 같은 기록을 한 번만 센다. 입력값 원문·영상 경로도 돌려주지 않는다.
create or replace function public.countable_records(p_challenge_id uuid, p_user_id uuid)
returns table (row_key text, day_key date, metric numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.md5(r.id::text), r.day_key,
         (r."values" ->> (
           select cf.key from public.challenges ch
           join public.challenge_fields cf on cf.id = ch.metric_field_id
           where ch.id = p_challenge_id
         ))::numeric
  from public.records r
  where r.challenge_id = p_challenge_id
    and r.user_id = p_user_id
    and public.is_group_member(public.group_of_challenge(p_challenge_id))
    and not public.is_blocked_by_me(p_user_id)
$$;
revoke execute on function public.countable_records(uuid, uuid) from public, anon;
grant execute on function public.countable_records(uuid, uuid) to authenticated;

-- 연속 기록. 20261123000005와 같고, 기록 날짜를 records RLS ∪ countable_records에서 읽는다.
create or replace function public.challenge_streak(p_challenge_id uuid, p_user_id uuid)
returns int
language sql
stable
security invoker
set search_path = ''
as $$
  with anchor as (
    select least(public.current_day_key(), c.end_date) as d
    from public.challenges c where c.id = p_challenge_id
  ),
  recs as (
    select pg_catalog.md5(r.id::text) as row_key, r.day_key from public.records r
    where r.challenge_id = p_challenge_id and r.user_id = p_user_id
    union
    select x.row_key, x.day_key from public.countable_records(p_challenge_id, p_user_id) x
  ),
  days as (
    select distinct r.day_key
    from recs r, anchor a
    where r.day_key <= a.d
  ),
  start as (
    select case when exists (select 1 from days, anchor a where days.day_key = a.d) then a.d else a.d - 1 end as s
    from anchor a
  ),
  ordered as (
    select d.day_key, row_number() over (order by d.day_key desc) as rn
    from days d, start s
    where d.day_key <= s.s
  )
  select count(*)::int
  from ordered o, start s
  where o.day_key = s.s - (o.rn - 1)::int
$$;
revoke execute on function public.challenge_streak(uuid, uuid) from public, anon;
grant execute on function public.challenge_streak(uuid, uuid) to authenticated;

-- 한 참여자의 진행률 한 줄. 20261123000005와 같고, 기록을 records RLS ∪ countable_records에서 읽는다.
create or replace function public.progress_row(p_challenge_id uuid, p_user_id uuid)
returns table (days int, streak int, rate numeric, spent numeric, remaining numeric, total numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with c as (
    select ch.type, ch.goal_value, ch.budget_amount,
           (select cf.key from public.challenge_fields cf where cf.id = ch.metric_field_id) as metric_key
    from public.challenges ch
    where ch.id = p_challenge_id
  ),
  recs as (
    select pg_catalog.md5(r.id::text) as row_key, r.day_key, (r."values" ->> c.metric_key)::numeric as metric
    from c
    join public.records r on r.challenge_id = p_challenge_id and r.user_id = p_user_id
    union
    select x.row_key, x.day_key, x.metric from public.countable_records(p_challenge_id, p_user_id) x
  ),
  agg as (
    select count(distinct r.day_key)::int as days, coalesce(sum(r.metric), 0) as metric_sum
    from recs r
  )
  select a.days,
         public.challenge_streak(p_challenge_id, p_user_id),
         case c.type
           when 'proof' then a.days / c.goal_value
           when 'accumulate' then a.metric_sum / c.goal_value
         end,
         case when c.type = 'budget' then a.metric_sum end,
         case when c.type = 'budget' then c.budget_amount - a.metric_sum end,
         case when c.type = 'accumulate' then a.metric_sum end
  from c, agg a
$$;
revoke execute on function public.progress_row(uuid, uuid) from public, anon;
grant execute on function public.progress_row(uuid, uuid) to authenticated;

-- 찌르기 버튼 상태. 20261123000104와 같고, recorded_today만 records RLS ∪ countable_records로 판정한다.
-- 숨긴 오늘 기록 때문에 버튼이 켜졌다가 send_nudge가 already_recorded를 내는 일을 막는다.
-- records RLS 쪽을 그대로 두므로 차단 동작(0413, #187)은 바뀌지 않는다.
create or replace function public.nudge_targets(p_challenge_id uuid)
returns table (user_id uuid, recorded_today boolean, cooldown_until timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select cp.user_id,
         (
           exists (
             select 1 from public.records r
             where r.challenge_id = cp.challenge_id and r.user_id = cp.user_id
               and r.day_key = public.current_day_key()
           )
           or exists (
             select 1 from public.countable_records(cp.challenge_id, cp.user_id) x
             where x.day_key = public.current_day_key()
           )
         ) as recorded_today,
         (
           select nullif(greatest(max(n.created_at) + interval '1 hour', public.app_now()), public.app_now())
           from public.nudges n
           where n.from_user_id = (select auth.uid()) and n.to_user_id = cp.user_id
         ) as cooldown_until
  from public.challenge_participants_public cp
  join public.challenges c on c.id = cp.challenge_id
  where cp.challenge_id = p_challenge_id
    and cp.user_id <> (select auth.uid())
    and public.is_group_member(c.group_id)
    and exists (
      select 1 from public.group_members gm
      where gm.group_id = c.group_id and gm.user_id = cp.user_id and gm.left_at is null
    )
$$;
revoke execute on function public.nudge_targets(uuid) from public, anon;
grant execute on function public.nudge_targets(uuid) to authenticated;

-- ─── 신고 기록 1년 보관(2026-12-01 결정, ADR-0028) ────────────────────

-- 신고한 지 1년이 지난 신고를 지운다. 지운 건수를 돌려준다. pg_cron이 매일 부른다(service_role 전용).
create or replace function public.purge_old_reports()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  delete from public.reports r where r.created_at < public.app_now() - interval '1 year';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke execute on function public.purge_old_reports() from public, anon, authenticated;
grant execute on function public.purge_old_reports() to service_role;

-- ─── 운영자 알림 재시도(SOC-R14, #194) ────────────────────────────────
-- 깨우기(pg_net)나 notify-operator가 실패하면 그 신고 알림이 다시 가지 않던 문제를 막는다.
-- notify-operator는 판단(받는 사람 OPERATOR_USER_ID, 문구)을 그대로 하고, outbox 넣기와 알림 표시(notified_at)만
-- 이 함수로 한 트랜잭션에 한다. 이미 표시된 신고면 넣지 않는다(재시도와 겹쳐도 운영자에게 한 번만 간다).
-- 문구는 notify-operator의 buildOperatorNotice가 만든다(detail·닉네임·영상 경로 없음). service_role 전용.
create or replace function public.enqueue_operator_notice(
  p_report_id uuid, p_operator_id uuid, p_title text, p_body text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.reports r set notified_at = public.app_now()
  where r.id = p_report_id and r.notified_at is null;
  if not found then
    return false;
  end if;
  insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data, thread_id)
  values (p_operator_id, null, 'report', null, p_title, p_body, jsonb_build_object('kind', 'report'), 'reports');
  return true;
end
$$;
revoke execute on function public.enqueue_operator_notice(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.enqueue_operator_notice(uuid, uuid, text, text) to service_role;

-- 알림 표시가 없는 신고를 다시 깨운다. 대상: 만든 지 5분 넘음(막 들어온 신고는 트리거의 깨우기에 맡김)
-- + 만든 지 24시간 이내(SOC-R14 운영자 확인 기한, 그 뒤는 대시보드로 확인) + 마지막 시도가 없거나 5분 넘음.
-- 시도한 적 없는 것부터, 그다음 마지막 시도가 오래된 순(그다음 만든 순)으로 최대 50건. 깨울 때 시도 시각을 찍어
-- 계속 실패하는 신고가 앞자리를 차지해 새 신고를 막지 않게 돈다(#194 리뷰). 깨운 건수를 돌려준다.
-- pg_net이 없으면 kick이 아무것도 하지 않는다. pg_cron이 5분마다 부른다.
create or replace function public.retry_operator_notices()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_id uuid;
  v_n int := 0;
begin
  for v_id in
    select r.id from public.reports r
    where r.notified_at is null
      and r.created_at <= v_now - interval '5 minutes'
      and r.created_at > v_now - interval '24 hours'
      and (r.last_notify_attempt_at is null or r.last_notify_attempt_at <= v_now - interval '5 minutes')
    order by r.last_notify_attempt_at nulls first, r.created_at, r.id
    limit 50
  loop
    update public.reports set last_notify_attempt_at = v_now where id = v_id;
    perform public.kick_notify_operator(v_id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end
$$;
revoke execute on function public.retry_operator_notices() from public, anon, authenticated;
grant execute on function public.retry_operator_notices() to service_role;

-- 20261123000408의 register_cron_jobs()를 다섯 작업 그대로 두고 신고 정리·운영자 재알림을 더해 다시 만든다
-- (pg_cron을 나중에 켜고 운영자가 다시 실행해도 기존 작업이 빠지지 않게). 같은 이름은 pg_cron이 바꿔 쓴다.
create or replace function public.register_cron_jobs()
returns int
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron 없음: cron 작업을 등록하지 않음';
    return 0;
  end if;
  -- cron 스키마는 PGlite에 없으므로 동적 SQL로 부른다(Global Constraints)
  execute $q$select cron.schedule('send-push-every-minute', '* * * * *', 'select public.kick_send_push()')$q$;
  execute $q$select cron.schedule('notify-media-expiring', '0 1 1 * *', 'select public.notify_media_expiring()')$q$;
  execute $q$select cron.schedule('care-tick', '* * * * *', 'select public.care_tick()')$q$;
  execute $q$select cron.schedule('purge-storage', '*/5 * * * *', 'select public.kick_purge_storage()')$q$;
  execute $q$select cron.schedule('expire-record-media', '30 19 * * *', 'select public.expire_record_media()')$q$;
  -- 매일 20:00 UTC(= 05:00 KST)
  execute $q$select cron.schedule('purge-old-reports', '0 20 * * *', 'select public.purge_old_reports()')$q$;
  -- 5분마다: 운영자 알림이 아직 outbox에 들어가지 않은 신고를 다시 깨운다(#194)
  execute $q$select cron.schedule('retry-operator-notices', '*/5 * * * *', 'select public.retry_operator_notices()')$q$;
  return 7;
end
$$;
revoke execute on function public.register_cron_jobs() from public, anon, authenticated;
grant execute on function public.register_cron_jobs() to service_role;

select public.register_cron_jobs();
