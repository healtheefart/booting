-- 신고·자동 숨김·운영자 알림(08-social, M5 Task 6, ADR-0013). SOC-R4, R5, R14
-- 신고한 기록·댓글·메시지는 신고한 사람에게 바로, 계속 숨긴다(결정 #20). 사용자 신고는 숨기지 않고 저장·운영자 알림만 한다.
-- 같은 대상을 서로 다른 3명이 신고하면 hidden_contents에 넣어 그룹 전체에서 숨긴다(SOC-R14).
-- 숨김은 records·comments·messages select 정책에서 거른다. 20261123000413의 차단 조건은 그대로 둔다.
-- 운영자 알림: 신고가 들어오면 트리거가 pg_net으로 Edge Function notify-operator를 깨운다(결정 #21).
--   notify-operator는 시크릿 OPERATOR_USER_ID의 push_outbox 행을 넣고, push_outbox 트리거·cron이 send-push로 보낸다.
-- 이미 적용된 마이그레이션은 고치지 않고 여기서 정책·함수를 다시 만든다.

-- ─── 표 ───────────────────────────────────────────────────────────────

-- 신고. 같은 사람이 같은 대상을 두 번 신고해도 한 번으로 센다. 넣기는 report_content RPC로만.
-- group_id: 대상이 속한 그룹(사용자 신고는 null). 그룹이 지워지면 신고도 지운다(그룹 데이터와 함께 정리).
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('record', 'comment', 'message', 'user')),
  target_id uuid not null,
  group_id uuid null references public.groups (id) on delete cascade,
  reason text not null check (reason in ('spam', 'abuse', 'sexual', 'violence', 'other')),
  detail text null check (char_length(detail) <= 200),
  created_at timestamptz not null default public.app_now(),
  constraint reports_once unique (reporter_id, target_type, target_id),
  -- 기타는 사유를 직접 적는다(SOC-R5). detail이 null이어도 통과하지 않게 coalesce한다.
  constraint reports_other_detail_check check (reason <> 'other' or char_length(btrim(coalesce(detail, ''))) >= 1)
);
alter table public.reports enable row level security;
create index reports_target_idx on public.reports (target_type, target_id);
create index reports_group_idx on public.reports (group_id) where group_id is not null;

-- 본인이 낸 신고만 본다. 운영자는 service_role(Supabase 대시보드)로 본다.
create policy reports_select on public.reports
for select to authenticated
using (reporter_id = (select auth.uid()));

revoke all on public.reports from anon;
revoke insert, update, delete on public.reports from authenticated;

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

-- 이 콘텐츠를 나에게서 숨기는가: 그룹 전체 숨김(hidden_contents)이거나 내가 신고했다(SOC-R5, R14).
-- RLS 정책이 쓴다. hidden_contents·남의 reports를 읽어야 해서 definer다. 참·거짓만 돌려준다.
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
      select 1 from public.reports r
      where r.reporter_id = auth.uid() and r.target_type = p_type and r.target_id = p_id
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
  else
    if p_target_type = 'record' then
      select public.group_of_challenge(r.challenge_id) into v_group from public.records r where r.id = p_target_id;
    elsif p_target_type = 'comment' then
      select c.group_id into v_group from public.comments c where c.id = p_target_id;
    else
      select m.group_id into v_group from public.messages m where m.id = p_target_id;
    end if;
    if v_group is null or not public.is_group_member(v_group) then
      raise exception using errcode = 'P0001', message = 'not_member';
    end if;
  end if;

  -- 같은 대상의 동시 신고를 줄 세운다(트리거의 신고자 수 세기가 앞선 신고를 보게).
  perform pg_advisory_xact_lock(hashtext('report:' || p_target_type || ':' || p_target_id::text));

  insert into public.reports (reporter_id, target_type, target_id, group_id, reason, detail, created_at)
  values (v_uid, p_target_type, p_target_id, v_group, p_reason, v_detail, public.app_now())
  on conflict (reporter_id, target_type, target_id) do nothing;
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

-- 기록: 같은 그룹 멤버(REC-R11) + 내가 차단한 사람 제외(SOC-R6, R12, 0413) + 숨김 제외(SOC-R5, R14).
-- day_reel·progress_row는 invoker라 따라온다.
drop policy records_select on public.records;
create policy records_select on public.records
for select to authenticated
using (
  public.is_group_member(public.group_of_challenge(challenge_id))
  and not public.is_blocked_by_me(user_id)
  and not public.is_hidden_for_me('record', id)
);

-- 댓글: 지운 댓글, 내가 차단한 사람의 댓글(0413), 숨긴 댓글은 보이지 않는다.
drop policy comments_select on public.comments;
create policy comments_select on public.comments
for select to authenticated
using (
  public.is_group_member(group_id)
  and deleted_at is null
  and not public.is_blocked_by_me(user_id)
  and not public.is_hidden_for_me('comment', id)
);

-- 메시지: 같은 그룹 멤버(20261123000003) + 숨긴 메시지 제외. view chat_messages(security_invoker)와 Realtime도 따른다.
-- 차단은 행을 빼지 않는다(ADR-0013, chat_messages.is_blocked_sender). 신고 숨김만 행을 뺀다.
drop policy messages_select on public.messages;
create policy messages_select on public.messages
for select to authenticated
using (
  public.is_group_member(group_id)
  and not public.is_hidden_for_me('message', id)
);
