-- 1대1 방(GRP-R21~R23)과 그룹 수 상한 없앰(GRP-R18). M8 Task 3, ADR-0033
-- 1대1 방은 kind = 'direct'인 그룹이다. 메시지·기록·Storage 경로·RLS는 그룹과 같은 것을 그대로 쓴다.

-- ─── groups.kind, 이름 규칙 ───────────────────────────────────────────

alter table public.groups
  add column kind text not null default 'group' check (kind in ('group', 'direct'));

-- 1대1 방은 이름이 없다(앱이 상대 이름을 보여 줌, GRP-R24). 그룹은 지금처럼 1~20자(GRP-R17).
alter table public.groups alter column name drop not null;
alter table public.groups drop constraint groups_name_check;
alter table public.groups add constraint groups_name_check check (
  (kind = 'group' and name is not null and char_length(trim(name)) between 1 and 20)
  or (kind = 'direct' and name is null)
);

-- ─── direct_rooms ─────────────────────────────────────────────────────

-- 1대1 방의 두 사람. user_low < user_high로 순서를 DB가 정한다(자기 자신과의 방도 막힘).
-- 사용자 참조는 set null: 탈퇴(delete_account_data)가 프로필을 지울 때 FK로 실패하지 않고, 방 행은 닫힌 채 남는다.
create table public.direct_rooms (
  group_id uuid primary key references public.groups (id) on delete cascade,
  user_low uuid null references public.profiles (id) on delete set null,
  user_high uuid null references public.profiles (id) on delete set null,
  closed_at timestamptz null,
  created_at timestamptz not null default now(),
  constraint direct_rooms_user_order check (user_low < user_high)
);
alter table public.direct_rooms enable row level security;

-- 두 사람이 모두 멤버인(열린) 방은 하나뿐(GRP-R21). 한 사람이 나가면 closed_at이 차고 새 방을 만들 수 있다(GRP-R23).
create unique index direct_rooms_open_pair on public.direct_rooms (user_low, user_high) where closed_at is null;
create index direct_rooms_user_high_idx on public.direct_rooms (user_high) where closed_at is null;

-- 읽기는 그 방의 현재 멤버만. 쓰기 정책·권한은 두지 않는다(ensure_direct_room과 트리거만 쓴다).
revoke all on public.direct_rooms from anon, authenticated;
grant select on public.direct_rooms to authenticated;
create policy direct_rooms_select on public.direct_rooms
for select to authenticated
using (public.is_group_member(group_id));

-- 1대1 방이 닫혔는가(한 사람이 나갔거나 탈퇴함). 방 행이 없는 1대1 방도 닫힌 것으로 본다. 내부용(트리거)
create or replace function public.is_closed_direct_room(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.groups g
    where g.id = gid and g.kind = 'direct'
      and not exists (select 1 from public.direct_rooms d where d.group_id = g.id and d.closed_at is null)
  )
$$;
revoke execute on function public.is_closed_direct_room(uuid) from public, anon, authenticated;

-- ─── 멤버 규칙 트리거 ─────────────────────────────────────────────────

-- 1대1 방 멤버는 두 사람뿐(GRP-R22).
create or replace function public.group_members_direct_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.groups g where g.id = new.group_id and g.kind = 'direct')
     and (select count(*) from public.group_members m where m.group_id = new.group_id) >= 2 then
    raise exception using errcode = 'P0001', message = 'direct_room_full';
  end if;
  return new;
end
$$;
revoke execute on function public.group_members_direct_limit() from public, anon, authenticated;

create trigger group_members_direct_limit
before insert on public.group_members
for each row execute function public.group_members_direct_limit();

-- 한 사람이 나가거나(left_at) 탈퇴해 멤버 행이 지워지면 방을 닫는다(GRP-R23). 그룹(kind = 'group')에는 행이 없어 아무 일도 없다.
create or replace function public.group_members_close_direct()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.direct_rooms set closed_at = public.app_now()
  where group_id = old.group_id and closed_at is null;
  return null;
end
$$;
revoke execute on function public.group_members_close_direct() from public, anon, authenticated;

create trigger group_members_close_direct_left
after update of left_at on public.group_members
for each row when (old.left_at is null and new.left_at is not null)
execute function public.group_members_close_direct();

create trigger group_members_close_direct_delete
after delete on public.group_members
for each row when (old.left_at is null)
execute function public.group_members_close_direct();

-- ─── 닫힌 1대1 방 쓰기 거부(GRP-R23) ─────────────────────────────────

-- 20261123000416 정의(text·image 규칙)에 닫힌 1대1 방 조건만 더한다. system 메시지(post_system_message)는 정책을 거치지 않는다.
alter policy messages_insert_own_text on public.messages
with check (
  public.is_group_member(group_id)
  and sender_id = (select auth.uid())
  and (
    (type = 'text' and image_path is null)
    or (
      type = 'image'
      and body is null
      and image_path = group_id::text || '/' || id::text || '.jpg'
    )
  )
  and not exists (
    select 1 from public.groups g
    where g.id = messages.group_id and g.kind = 'direct'
      and not exists (select 1 from public.direct_rooms d where d.group_id = g.id and d.closed_at is null)
  )
);

-- 기록. records_before_insert(그 밖의 규칙)와 따로 둔다.
create or replace function public.records_direct_closed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_closed_direct_room(public.group_of_challenge(new.challenge_id)) then
    raise exception using errcode = 'P0001', message = 'direct_closed';
  end if;
  return new;
end
$$;
revoke execute on function public.records_direct_closed() from public, anon, authenticated;

create trigger records_direct_closed
before insert on public.records
for each row execute function public.records_direct_closed();

-- ─── 방장 권한 거부(GRP-R22) ─────────────────────────────────────────

-- 20261123000401 정의에 kind 확인만 더한다. rename_group·kick_member·transfer_owner·delete_group·unban_member가 이 함수를 거친다.
-- (list_group_bans는 거치지 않지만 1대1 방에는 owner도 내보낸 사람도 없어 빈 목록이거나 not_owner다.)
create or replace function public.lock_group_as_owner(p_group_id uuid)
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

  perform 1 from public.groups where id = p_group_id for update;

  select role into v_role
  from public.group_members
  where group_id = p_group_id and user_id = v_uid and left_at is null;
  if v_role is null then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;
  if exists (select 1 from public.groups where id = p_group_id and kind = 'direct') then
    raise exception using errcode = 'P0001', message = 'direct_not_allowed';
  end if;
  if v_role <> 'owner' then
    raise exception using errcode = 'P0001', message = 'not_owner';
  end if;
end
$$;
revoke execute on function public.lock_group_as_owner(uuid) from public, anon, authenticated;

-- ─── 그룹 만들기·초대: 상한 없앰(GRP-R18), 1대1 방 초대 거부(GRP-R22) ──────

-- 20261123000003 정의에서 10개 상한과 그 잠금만 뺀다.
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

  insert into public.groups (name, created_by) values (v_name, v_uid) returning id into v_gid;
  insert into public.group_members (group_id, user_id, role, joined_at, last_read_at)
  values (v_gid, v_uid, 'owner', public.app_now(), public.app_now());
  return v_gid;
end
$$;
revoke execute on function public.create_group(text) from public, anon;
grant execute on function public.create_group(text) to authenticated;

-- 20261123000003 정의에 kind 확인만 더한다.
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
  if exists (select 1 from public.groups where id = p_group_id and kind = 'direct') then
    raise exception using errcode = 'P0001', message = 'direct_not_allowed';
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

-- 20261123000401 정의(잠금 뒤 차단 재확인 포함)에서 10개 상한과 그 잠금만 빼고 kind 확인을 더한다.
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
  v_kind text;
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
  select g.id, g.kind into v_gid, v_kind from public.groups g where g.id = v_invite.group_id for update;
  if v_gid is null then
    raise exception using errcode = 'P0001', message = 'invite_not_found';
  end if;
  -- 1대1 방에는 초대로 들어올 수 없다(GRP-R22).
  if v_kind = 'direct' then
    raise exception using errcode = 'P0001', message = 'direct_not_allowed';
  end if;

  -- 잠금을 잡은 뒤 다시 확인한다. kick_member도 같은 행을 잠그므로 동시에 수락해도 내보낸 사람이 들어오지 못한다(GRP-R20).
  if exists (select 1 from public.group_bans b where b.group_id = v_gid and b.user_id = v_uid) then
    raise exception using errcode = 'P0001', message = 'banned_from_group';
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

-- ─── 1대1 방 RPC(GRP-R21) ────────────────────────────────────────────

-- 호출자와 p_other의 열린 1대1 방 id. 없으면 null(만들지 않는다).
create or replace function public.find_direct_room(p_other uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_other is null or p_other = v_uid then
    return null;
  end if;
  return (
    select d.group_id from public.direct_rooms d
    where d.user_low = least(v_uid, p_other) and d.user_high = greatest(v_uid, p_other)
      and d.closed_at is null
  );
end
$$;
revoke execute on function public.find_direct_room(uuid) from public, anon;
grant execute on function public.find_direct_room(uuid) to authenticated;

-- 열린 1대1 방이 있으면 그 id, 없으면 만들고 두 사람을 member로 넣는다(시스템 입장 메시지 없음).
-- 새로 만들 때만: 내가 차단했으면 direct_blocked. 상대가 나를 차단했거나 지금 같은 그룹(kind = 'group')에
-- 둘 다 현재 멤버로 있지 않으면 direct_not_shared_group(같은 이유로 묶어 차단 사실을 알리지 않음, SOC-R12).
create or replace function public.ensure_direct_room(p_other uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_gid uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_other is null or p_other = v_uid then
    raise exception using errcode = 'P0001', message = 'direct_not_shared_group';
  end if;
  v_low := least(v_uid, p_other);
  v_high := greatest(v_uid, p_other);

  -- 두 사람 단위로 줄 세워 동시 호출이 방을 둘 만들지 않게 한다(유일 인덱스가 마지막 방어선).
  perform pg_advisory_xact_lock(hashtext('direct_room:' || v_low::text || ':' || v_high::text));

  select d.group_id into v_gid from public.direct_rooms d
  where d.user_low = v_low and d.user_high = v_high and d.closed_at is null;
  if v_gid is not null then
    return v_gid;
  end if;

  if public.has_blocked(v_uid, p_other) then
    raise exception using errcode = 'P0001', message = 'direct_blocked';
  end if;
  -- shares_group_with는 나간 멤버도 참이라 쓰지 않는다. 두 사람 모두 현재 멤버인 그룹이 있어야 한다.
  if public.has_blocked(p_other, v_uid) or not exists (
    select 1
    from public.group_members a
    join public.group_members b on b.group_id = a.group_id
    join public.groups g on g.id = a.group_id
    where a.user_id = v_uid and a.left_at is null
      and b.user_id = p_other and b.left_at is null
      and g.kind = 'group'
  ) then
    raise exception using errcode = 'P0001', message = 'direct_not_shared_group';
  end if;

  insert into public.groups (kind, name, created_by) values ('direct', null, v_uid) returning id into v_gid;
  insert into public.group_members (group_id, user_id, role, joined_at, last_read_at)
  values (v_gid, v_low, 'member', public.app_now(), public.app_now()),
         (v_gid, v_high, 'member', public.app_now(), public.app_now());
  insert into public.direct_rooms (group_id, user_low, user_high) values (v_gid, v_low, v_high);
  return v_gid;
end
$$;
revoke execute on function public.ensure_direct_room(uuid) from public, anon;
grant execute on function public.ensure_direct_room(uuid) to authenticated;

-- ─── 채팅·활동 소식 푸시: 1대1 방 제목(GRP-R22, CHAT-R8) ─────────────────

-- 20261123000802_notify_settings.sql 정의를 그대로 이어받고, 제목만 coalesce(그룹 이름, 보낸·기록한 사람 닉네임)으로 바꾼다.
-- 1대1 방은 이름이 없어(null) 제목이 상대 닉네임이 된다(결정 M8-1대1 방 알림 제목). 차단 거르기·push_allowed·revoke 그대로.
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
  v_day_key date;
  v_nick text;
begin
  select g.name into v_group_name from public.groups g where g.id = new.group_id;

  if new.type in ('text', 'image') then
    v_nick := public.nickname_of(new.sender_id);
    insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data, thread_id)
    select m.user_id, new.group_id, 'chat', new.id, coalesce(v_group_name, v_nick),
           case when new.type = 'image' then v_nick || ': 사진을 보냈어요'
                else v_nick || ': ' || public.push_preview(new.body) end,
           jsonb_build_object('kind', 'chat', 'groupId', new.group_id),
           'group:' || new.group_id
    from public.group_members m
    where m.group_id = new.group_id
      and m.left_at is null
      and not m.chat_muted
      and m.user_id is distinct from new.sender_id
      and not public.has_blocked(m.user_id, new.sender_id)
      and public.push_allowed(m.user_id, 'chat');

  elsif new.type = 'system' and new.system_kind = 'activity' and new.ref_type = 'record' then
    select r.user_id, r.challenge_id, r.day_key into v_record_user, v_challenge, v_day_key
    from public.records r where r.id = new.ref_id;
    if v_record_user is null then
      return null;
    end if;
    v_nick := public.nickname_of(v_record_user);
    insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data, thread_id)
    select m.user_id, new.group_id, 'activity', new.id, coalesce(v_group_name, v_nick),
           v_nick || '님이 ''' || public.receiver_title(v_challenge, m.user_id) || ''' 기록을 남겼어요',
           jsonb_build_object(
             'kind', 'activity', 'groupId', new.group_id, 'messageId', new.id,
             'challengeId', v_challenge, 'userId', v_record_user, 'dayKey', v_day_key
           ),
           'group:' || new.group_id
    from public.group_members m
    where m.group_id = new.group_id
      and m.left_at is null
      and not m.chat_muted
      and m.user_id <> v_record_user
      and not public.has_blocked(m.user_id, v_record_user);
  end if;
  return null;
end
$$;
revoke execute on function public.messages_after_insert_push() from public, anon, authenticated;
