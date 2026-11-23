-- 그룹·멤버·초대·차단·메시지·Storage 삭제 대기열(02-groups, 03-chat의 messages 표).
-- GRP-R1, R3, R4, R6~R8, R10~R12, R15~R18, R20, AUTH-R10

-- ─── 테이블 ───────────────────────────────────────────────────────────

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 20),
  created_by uuid null references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.groups enable row level security;

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz null,
  last_read_at timestamptz not null default now(),
  chat_muted boolean not null default false,
  primary key (group_id, user_id)
);
alter table public.group_members enable row level security;

-- 그룹당 현재 owner 한 명(GRP-R12)
create unique index group_members_one_owner on public.group_members (group_id)
  where role = 'owner' and left_at is null;
create index group_members_user_idx on public.group_members (user_id) where left_at is null;

create table public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  code text not null unique check (code ~ '^[0-9A-Za-z]{12}$'),
  created_by uuid null references public.profiles (id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.group_invites enable row level security;

create table public.group_bans (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  banned_by uuid null references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.group_bans enable row level security;

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  sender_id uuid null references public.profiles (id) on delete set null,
  type text not null check (type in ('text', 'image', 'system')),
  body text null,
  image_path text null,
  ref_id uuid null,
  ref_type text null,
  system_kind text null check (system_kind in ('activity', 'notice')),
  created_at timestamptz not null default now(),
  constraint messages_text_body check (type <> 'text' or (body is not null and char_length(trim(body)) >= 1 and char_length(body) <= 1000)),
  constraint messages_image_path check (type <> 'image' or image_path is not null),
  constraint messages_system_kind check (type <> 'system' or system_kind is not null)
);
alter table public.messages enable row level security;
create index messages_group_created_idx on public.messages (group_id, created_at);

-- Storage 파일 삭제 대기열. Edge Function(service_role)만 읽는다. 앱 정책 없음.
-- bucket: 'records' | 'avatars'(채팅 사진 버킷은 M5). 그룹 접두사 삭제는 records 버킷 행 하나.
create table public.storage_deletions (
  id bigserial primary key,
  bucket text not null check (bucket in ('records', 'avatars')), -- 버킷이 늘면 이 제약도 바꾼다(M5 chat-images)
  path text not null,
  is_prefix boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.storage_deletions enable row level security;
revoke all on public.storage_deletions from anon, authenticated;

-- ─── 헬퍼 함수 ────────────────────────────────────────────────────────

-- 현재 사용자가 그 그룹의 현재 멤버인가(left_at is null). 모든 그룹 데이터 RLS가 쓴다.
create or replace function public.is_group_member(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.group_members m
    where m.group_id = gid and m.user_id = auth.uid() and m.left_at is null
  )
$$;
revoke execute on function public.is_group_member(uuid) from public, anon;
grant execute on function public.is_group_member(uuid) to authenticated;

-- 현재 사용자가 지금 속한 그룹에 uid가 있거나 있었는가(나간 멤버 이름 표시용, GRP-R16)
create or replace function public.shares_group_with(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.group_members me
    join public.group_members other on other.group_id = me.group_id
    where me.user_id = auth.uid() and me.left_at is null and other.user_id = uid
  )
$$;
revoke execute on function public.shares_group_with(uuid) from public, anon;
grant execute on function public.shares_group_with(uuid) to authenticated;

-- 현재 사용자가 그 그룹의 현재 owner인가(group_bans select 정책용)
create or replace function public.is_group_owner(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.group_members m
    where m.group_id = gid and m.user_id = auth.uid() and m.left_at is null and m.role = 'owner'
  )
$$;
revoke execute on function public.is_group_owner(uuid) from public, anon;
grant execute on function public.is_group_owner(uuid) to authenticated;

-- base62 무작위 코드. pgcrypto(gen_random_bytes) 대신 gen_random_uuid()의 무작위 바이트를 쓴다.
-- uuid v4 앞 32비트는 모두 무작위다. 글자마다 새 uuid를 써서 글자 하나당 약 5.95비트(12자 ≈ 71비트).
create or replace function public.random_code(len int)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  result text := '';
  n bigint;
begin
  for i in 1..len loop
    n := ('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint;
    result := result || substr(alphabet, (n % 62)::int + 1, 1);
  end loop;
  return result;
end
$$;
revoke execute on function public.random_code(int) from public, anon, authenticated;

-- system 메시지 넣기(내부용). kind: 기록 소식 'activity', 들어옴·나감·방장·챌린지 생성 'notice'
create or replace function public.post_system_message(gid uuid, body text, ref_type text, ref_id uuid, kind text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.messages (group_id, sender_id, type, body, ref_type, ref_id, system_kind)
  values (gid, null, 'system', body, ref_type, ref_id, kind)
  returning id into v_id;
  return v_id;
end
$$;
revoke execute on function public.post_system_message(uuid, text, text, uuid, text) from public, anon, authenticated;

-- 표시용 닉네임(온보딩 전이면 빈 이름 대신 '알 수 없음')
create or replace function public.nickname_of(uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.nickname from public.profiles p where p.id = uid), '알 수 없음')
$$;
revoke execute on function public.nickname_of(uuid) from public, anon, authenticated;

-- 현재 owner가 없으면 joined_at이 가장 이른 현재 멤버를 owner로(GRP-R15). 내부용(나가기·탈퇴)
create or replace function public.succeed_owner(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next uuid;
begin
  if exists (
    select 1 from public.group_members
    where group_id = p_group_id and role = 'owner' and left_at is null
  ) then
    return;
  end if;

  select user_id into v_next
  from public.group_members
  where group_id = p_group_id and left_at is null
  order by joined_at, user_id
  limit 1;

  if v_next is null then
    return;
  end if;

  update public.group_members set role = 'owner'
  where group_id = p_group_id and user_id = v_next;

  perform public.post_system_message(
    p_group_id, public.nickname_of(v_next) || '님이 방장이 되었어요', 'member', v_next, 'notice'
  );
end
$$;
revoke execute on function public.succeed_owner(uuid) from public, anon, authenticated;

-- ─── RPC ──────────────────────────────────────────────────────────────

create or replace function public.create_group(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := trim(p_name);
  v_gid uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if v_name is null or char_length(v_name) not between 1 and 20 then
    raise exception using errcode = 'P0001', message = 'invalid_group_name';
  end if;
  -- 같은 사용자의 동시 생성·수락이 10개 상한을 넘지 않게 사용자 단위로 줄 세운다.
  perform pg_advisory_xact_lock(hashtext('group_membership:' || v_uid::text));
  if (select count(*) from public.group_members where user_id = v_uid and left_at is null) >= 10 then
    raise exception using errcode = 'P0001', message = 'group_limit_reached';
  end if;

  insert into public.groups (name, created_by) values (v_name, v_uid) returning id into v_gid;
  insert into public.group_members (group_id, user_id, role, joined_at, last_read_at)
  values (v_gid, v_uid, 'owner', public.app_now(), public.app_now());
  return v_gid;
end
$$;
revoke execute on function public.create_group(text) from public, anon;
grant execute on function public.create_group(text) to authenticated;

create or replace function public.create_invite(p_group_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if not public.is_group_member(p_group_id) then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;

  loop
    v_code := public.random_code(12);
    begin
      insert into public.group_invites (group_id, code, created_by, expires_at)
      values (p_group_id, v_code, v_uid, public.app_now() + interval '7 days');
      return v_code;
    exception when unique_violation then
      -- 코드가 겹치면(사실상 없음) 다시 만든다
    end;
  end loop;
end
$$;
revoke execute on function public.create_invite(uuid) from public, anon;
grant execute on function public.create_invite(uuid) to authenticated;

create or replace function public.preview_invite(p_code text)
returns table (group_id uuid, name text, member_count int, expired boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  return query
  select g.id, g.name,
         (select count(*)::int from public.group_members m where m.group_id = g.id and m.left_at is null),
         i.expires_at <= public.app_now()
  from public.group_invites i
  join public.groups g on g.id = i.group_id
  where i.code = p_code;
end
$$;
revoke execute on function public.preview_invite(text) from public, anon;
grant execute on function public.preview_invite(text) to authenticated;

create or replace function public.accept_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.group_invites%rowtype;
  v_gid uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  select * into v_invite from public.group_invites where code = p_code;
  if not found then
    raise exception using errcode = 'P0001', message = 'invite_not_found';
  end if;
  if v_invite.expires_at <= public.app_now() then
    raise exception using errcode = 'P0001', message = 'invite_expired';
  end if;
  if exists (select 1 from public.group_bans b where b.group_id = v_invite.group_id and b.user_id = v_uid) then
    raise exception using errcode = 'P0001', message = 'banned_from_group';
  end if;

  -- 그룹 행을 잠가 동시 수락이 정원(30명)을 넘지 못하게 한다(GRP-R8).
  select g.id into v_gid from public.groups g where g.id = v_invite.group_id for update;
  if v_gid is null then
    raise exception using errcode = 'P0001', message = 'invite_not_found';
  end if;

  -- 이미 현재 멤버면 그대로 돌려준다(GRP-R6)
  if exists (
    select 1 from public.group_members
    where group_id = v_gid and user_id = v_uid and left_at is null
  ) then
    return v_gid;
  end if;

  if (select count(*) from public.group_members where group_id = v_gid and left_at is null) >= 30 then
    raise exception using errcode = 'P0001', message = 'group_full';
  end if;

  perform pg_advisory_xact_lock(hashtext('group_membership:' || v_uid::text));
  if (select count(*) from public.group_members where user_id = v_uid and left_at is null) >= 10 then
    raise exception using errcode = 'P0001', message = 'group_limit_reached';
  end if;

  insert into public.group_members (group_id, user_id, role, joined_at, left_at, last_read_at)
  values (v_gid, v_uid, 'member', public.app_now(), null, public.app_now())
  on conflict (group_id, user_id) do update
    set role = 'member', joined_at = excluded.joined_at, left_at = null, last_read_at = excluded.last_read_at;

  perform public.post_system_message(
    v_gid, public.nickname_of(v_uid) || '님이 들어왔어요', 'member', v_uid, 'notice'
  );
  return v_gid;
end
$$;
revoke execute on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;

create or replace function public.leave_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  -- 그룹 행을 잠가 동시 나가기·수락의 순서를 정한다.
  perform 1 from public.groups where id = p_group_id for update;

  select role into v_role
  from public.group_members
  where group_id = p_group_id and user_id = v_uid and left_at is null;
  if v_role is null then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;

  -- 마지막 멤버면 그룹과 하위 데이터를 지우고 Storage 파일 삭제를 예약한다(GRP-R10).
  if (select count(*) from public.group_members where group_id = p_group_id and left_at is null) = 1 then
    insert into public.storage_deletions (bucket, path, is_prefix) values ('records', p_group_id::text || '/', true);
    delete from public.groups where id = p_group_id;
    return;
  end if;

  update public.group_members
     set left_at = public.app_now(), role = 'member'
   where group_id = p_group_id and user_id = v_uid;

  perform public.post_system_message(
    p_group_id, public.nickname_of(v_uid) || '님이 나갔어요', 'member', v_uid, 'notice'
  );

  if v_role = 'owner' then
    perform public.succeed_owner(p_group_id);
  end if;
end
$$;
revoke execute on function public.leave_group(uuid) from public, anon;
grant execute on function public.leave_group(uuid) to authenticated;

-- ─── RLS ──────────────────────────────────────────────────────────────
-- insert·update·delete는 RPC(security definer)로만. 아래 정책이 없는 동작은 모두 거부된다.

create policy groups_select on public.groups
for select to authenticated
using (public.is_group_member(id));

-- 나간 멤버 행도 보인다(닉네임 옆 '(나감)' 표시용, GRP-R16). update 정책은 M2(mark_read, set_chat_muted RPC)에서 다룬다.
create policy group_members_select on public.group_members
for select to authenticated
using (public.is_group_member(group_id));

create policy group_invites_select on public.group_invites
for select to authenticated
using (public.is_group_member(group_id));

-- 초대 만들기는 create_invite RPC로만 한다(코드 무작위성·7일 만료를 DB가 정함). 지우기는 만든 사람.
create policy group_invites_delete on public.group_invites
for delete to authenticated
using (created_by = (select auth.uid()) and public.is_group_member(group_id));

create policy group_bans_select on public.group_bans
for select to authenticated
using (public.is_group_owner(group_id));

-- M1은 select만. insert(text·image)는 M2 채팅에서 더한다. system 메시지는 post_system_message로만.
create policy messages_select on public.messages
for select to authenticated
using (public.is_group_member(group_id));

-- ─── 프로필 공개 범위를 같은 그룹 멤버로 넓힌다(AUTH-R10) ──────────────
-- profiles_select는 본인만 그대로 둔다(large_text·age_confirmed_at·last_seen_at·activity_status 보호).
-- 다른 사람은 이 view(id, nickname, avatar_url)로만 읽는다.

create or replace view public.public_profiles
with (security_invoker = false)
as
select p.id, p.nickname, p.avatar_url
from public.profiles p
where p.id = (select auth.uid()) or public.shares_group_with(p.id);

revoke all on public.public_profiles from public, anon, authenticated;
grant select on public.public_profiles to authenticated;
