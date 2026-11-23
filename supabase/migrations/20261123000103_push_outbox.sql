-- 푸시 발송 대기열과 1분 묶음(03-chat, ADR-0008). CHAT-R8, R10, R11, R14, R15, AUTH-R10
-- 모든 푸시는 이 표를 거친다. 받는 사람·문구·data를 SQL에서 다 계산해 넣고,
-- Edge Function send-push(service_role)가 claim_push_batch()로 받아 Expo로 보내기만 한다.

create table public.push_outbox (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid null references public.groups (id) on delete cascade,
  kind text not null check (kind in ('chat', 'activity', 'nudge', 'media_expiring')),
  message_id uuid null references public.messages (id) on delete cascade,
  title text not null,
  body text not null,
  data jsonb not null,
  created_at timestamptz not null default public.app_now(),
  sent_at timestamptz null
);
alter table public.push_outbox enable row level security;
create index push_outbox_user_group_sent_idx on public.push_outbox (user_id, group_id, sent_at);
create index push_outbox_unsent_idx on public.push_outbox (sent_at) where sent_at is null;

-- 앱 정책 없음. 표·시퀀스 권한도 API 역할에서 회수한다(service_role만).
revoke all on public.push_outbox from anon, authenticated;
revoke all on sequence public.push_outbox_id_seq from anon, authenticated;

-- ─── 내부 함수 ────────────────────────────────────────────────────────

-- 받는 사람에게 보여 줄 챌린지 제목: 그 사람의 custom_title, 없으면(참여자가 아니어도) 기본 제목(CHAT-R14, SOC-R11)
create or replace function public.receiver_title(p_challenge_id uuid, p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select cp.custom_title from public.challenge_participants cp
      where cp.challenge_id = p_challenge_id and cp.user_id = p_user_id),
    (select c.title from public.challenges c where c.id = p_challenge_id)
  )
$$;
revoke execute on function public.receiver_title(uuid, uuid) from public, anon, authenticated;

-- 푸시 본문 미리보기: 줄바꿈·탭(앞뒤 공백 포함)을 공백 하나로 바꾸고 앞뒤 공백을 지운 뒤,
-- 100자를 넘으면 100자 + '…'(CHAT-R8)
create or replace function public.push_preview(p_body text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when char_length(t) > 100 then left(t, 100) || '…' else t end
  from (
    select pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_body, ''), '\s*[\r\n\t]+\s*', ' ', 'g')) as t
  ) s
$$;
revoke execute on function public.push_preview(text) from public, anon, authenticated;

-- ─── 메시지 → outbox ──────────────────────────────────────────────────
-- text: 현재 멤버 − 보낸 사람 − chat_muted. 활동 소식(system_kind = 'activity', ref_type = 'record'):
-- 현재 멤버 − 기록한 사람 − chat_muted. 그 밖의 system(안내) 메시지는 푸시하지 않는다(CHAT-R15).
-- 차단 관계 제외는 M5(SOC-R6, R12)가 받는 사람 계산에 더한다.
create or replace function public.messages_after_insert_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group_name text;
  v_record_user uuid;
  v_challenge uuid;
  v_nick text;
begin
  select g.name into v_group_name from public.groups g where g.id = new.group_id;

  if new.type = 'text' then
    v_nick := public.nickname_of(new.sender_id);
    insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data)
    select m.user_id, new.group_id, 'chat', new.id, v_group_name,
           v_nick || ': ' || public.push_preview(new.body),
           jsonb_build_object('kind', 'chat', 'groupId', new.group_id)
    from public.group_members m
    where m.group_id = new.group_id
      and m.left_at is null
      and not m.chat_muted
      and m.user_id is distinct from new.sender_id;

  elsif new.type = 'system' and new.system_kind = 'activity' and new.ref_type = 'record' then
    select r.user_id, r.challenge_id into v_record_user, v_challenge
    from public.records r where r.id = new.ref_id;
    if v_record_user is null then
      return null;
    end if;
    v_nick := public.nickname_of(v_record_user);
    insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data)
    select m.user_id, new.group_id, 'activity', new.id, v_group_name,
           v_nick || '님이 ''' || public.receiver_title(v_challenge, m.user_id) || ''' 기록을 남겼어요',
           jsonb_build_object('kind', 'activity', 'groupId', new.group_id, 'messageId', new.id)
    from public.group_members m
    where m.group_id = new.group_id
      and m.left_at is null
      and not m.chat_muted
      and m.user_id <> v_record_user;
  end if;
  return null;
end
$$;
revoke execute on function public.messages_after_insert_push() from public, anon, authenticated;

create trigger messages_after_insert_push
after insert on public.messages
for each row execute function public.messages_after_insert_push();

-- ─── send-push 깨우기 ─────────────────────────────────────────────────
-- pg_net과 Vault가 있을 때만(호스팅) send-push를 부른다. PGlite·로컬에는 없으니 아무것도 하지 않는다.
-- 깨우기에 실패해도 메시지 쓰기는 막지 않는다(pg_cron이 1분마다 다시 부른다). 로그에 URL·비밀을 남기지 않는다.
create or replace function public.kick_send_push()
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
      select (select decrypted_secret from vault.decrypted_secrets where name = 'send_push_url'),
             (select decrypted_secret from vault.decrypted_secrets where name = 'send_push_secret')
    $q$ into v_url, v_secret;
    if v_url is null or v_secret is null then
      return;
    end if;
    execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2)'
    using v_url, jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret);
  exception when others then
    raise warning 'kick_send_push failed: %', sqlstate;
  end;
end
$$;
revoke execute on function public.kick_send_push() from public, anon, authenticated;
grant execute on function public.kick_send_push() to service_role;

-- 문(statement) 트리거: INSERT 한 번(받는 사람 여러 명)에 한 번만 깨운다. 넣은 행이 없으면 부르지 않는다.
create or replace function public.push_outbox_after_insert_kick()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from inserted_rows) then
    perform public.kick_send_push();
  end if;
  return null;
end
$$;
revoke execute on function public.push_outbox_after_insert_kick() from public, anon, authenticated;

create trigger push_outbox_after_insert_kick
after insert on public.push_outbox
referencing new table as inserted_rows
for each statement execute function public.push_outbox_after_insert_kick();

-- ─── 보낼 것 받기 ─────────────────────────────────────────────────────
-- nudge·media_expiring: 행마다 1건. chat·activity: (받는 사람, 그룹)마다 마지막 발송 후 1분이 지났으면
-- 미발송 1건은 그대로, 2건 이상은 '새 메시지 N개' 1건으로 묶는다(CHAT-R11). 1분이 안 됐으면 남겨 둔다.
-- webhook과 cron이 동시에 불러도 같은 행이 두 번 나가지 않게 for update skip locked로 잡고 sent_at을 찍는다.
-- 보낸 지 1일 지난 행은 지운다. media_expiring은 월 1회 중복 판정(notify_media_expiring)에 쓰므로 40일 둔다.
create or replace function public.claim_push_batch()
returns table (user_id uuid, title text, body text, data jsonb, outbox_ids bigint[])
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_now timestamptz := public.app_now();
begin
  -- 동시 호출을 줄 세운다. 그래야 뒤 호출이 앞 호출의 sent_at을 보고 1분 규칙을 지킨다.
  perform pg_advisory_xact_lock(hashtext('claim_push_batch'));

  delete from public.push_outbox o
  where o.sent_at is not null
    and o.sent_at < v_now - case when o.kind = 'media_expiring' then interval '40 days' else interval '1 day' end;

  return query
  with pending as materialized (
    select o.id, o.user_id, o.group_id, o.kind, o.title, o.body, o.data
    from public.push_outbox o
    where o.sent_at is null
    order by o.id
    for update skip locked
  ),
  last_sent as (
    select o.user_id, o.group_id, max(o.sent_at) as last_at
    from public.push_outbox o
    where o.sent_at is not null and o.kind in ('chat', 'activity')
      and exists (select 1 from pending p where p.user_id = o.user_id and p.group_id = o.group_id)
    group by o.user_id, o.group_id
  ),
  ready as (
    select p.user_id, p.group_id, count(*)::int as n, array_agg(p.id order by p.id) as ids, min(p.id) as first_id
    from pending p
    left join last_sent l on l.user_id = p.user_id and l.group_id = p.group_id
    where p.kind in ('chat', 'activity')
      and (l.last_at is null or v_now - l.last_at >= interval '1 minute')
    group by p.user_id, p.group_id
  ),
  batches as (
    select p.user_id, p.title, p.body, p.data, array[p.id] as ids
    from pending p
    where p.kind not in ('chat', 'activity')
    union all
    select r.user_id,
           case when r.n = 1 then f.title else g.name end,
           case when r.n = 1 then f.body else '새 메시지 ' || r.n || '개' end,
           case when r.n = 1 then f.data else jsonb_build_object('kind', 'chat', 'groupId', r.group_id) end,
           r.ids
    from ready r
    join pending f on f.id = r.first_id
    join public.groups g on g.id = r.group_id
  ),
  marked as (
    update public.push_outbox o set sent_at = v_now
    where o.id in (select unnest(b.ids) from batches b)
    returning o.id
  )
  select b.user_id, b.title, b.body, b.data, b.ids
  from batches b
  where exists (select 1 from marked);
end
$$;
revoke execute on function public.claim_push_batch() from public, anon, authenticated;
grant execute on function public.claim_push_batch() to service_role;

-- Expo 일시 오류로 못 보낸 행을 되돌린다. 다음 claim에서 다시 나온다.
create or replace function public.unclaim_push(p_ids bigint[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.push_outbox set sent_at = null where id = any (p_ids)
$$;
revoke execute on function public.unclaim_push(bigint[]) from public, anon, authenticated;
grant execute on function public.unclaim_push(bigint[]) to service_role;
