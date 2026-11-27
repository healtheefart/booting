-- 그룹 관리: 이름 변경, 멤버 내보내기, owner 위임, 그룹 삭제, 내보낸 멤버 목록·해제.
-- GRP-R12~R15, R20 (M5 Task 1)
-- 모든 RPC는 groups 행을 for update로 잠근 뒤 owner를 확인한다(동시 나가기·수락·위임과 순서를 맞춤).

-- ─── 내부 함수 ────────────────────────────────────────────────────────

-- 그룹 행을 잠그고 호출자가 현재 owner인지 확인한다. 현재 멤버가 아니면 not_member, owner가 아니면 not_owner.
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
  if v_role <> 'owner' then
    raise exception using errcode = 'P0001', message = 'not_owner';
  end if;
end
$$;
revoke execute on function public.lock_group_as_owner(uuid) from public, anon, authenticated;

-- 그룹과 하위 데이터를 지우고(cascade) Storage 파일 삭제를 예약한다. 버킷마다 '{gid}/' 접두사 한 행.
-- 지금은 records 버킷만(채팅 사진 버킷은 만들어질 때 이 함수에 행을 더한다).
create or replace function public.delete_group_rows(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.storage_deletions (bucket, path, is_prefix)
  values ('records', p_group_id::text || '/', true);
  delete from public.groups where id = p_group_id;
end
$$;
revoke execute on function public.delete_group_rows(uuid) from public, anon, authenticated;

-- ─── M1 leave_group: 마지막 멤버 경로가 delete_group_rows를 쓰게 ──────────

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
    perform public.delete_group_rows(p_group_id);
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

-- ─── RPC ──────────────────────────────────────────────────────────────

create or replace function public.rename_group(p_group_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(p_name);
begin
  perform public.lock_group_as_owner(p_group_id);
  if v_name is null or char_length(v_name) not between 1 and 20 then
    raise exception using errcode = 'P0001', message = 'invalid_group_name';
  end if;
  update public.groups set name = v_name where id = p_group_id;
end
$$;
revoke execute on function public.rename_group(uuid, text) from public, anon;
grant execute on function public.rename_group(uuid, text) to authenticated;

create or replace function public.kick_member(p_group_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.lock_group_as_owner(p_group_id);
  if p_user_id = auth.uid() then
    raise exception using errcode = 'P0001', message = 'cannot_kick_self';
  end if;
  if not exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id and left_at is null
  ) then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;

  update public.group_members
     set left_at = public.app_now(), role = 'member'
   where group_id = p_group_id and user_id = p_user_id;

  -- 내보낸 사람은 유효한 초대로도 다시 못 들어온다(GRP-R20). accept_invite가 이 표를 본다.
  insert into public.group_bans (group_id, user_id, banned_by)
  values (p_group_id, p_user_id, auth.uid())
  on conflict (group_id, user_id) do nothing;

  perform public.post_system_message(
    p_group_id, public.nickname_of(p_user_id) || '님을 내보냈어요', 'member', p_user_id, 'notice'
  );
end
$$;
revoke execute on function public.kick_member(uuid, uuid) from public, anon;
grant execute on function public.kick_member(uuid, uuid) to authenticated;

create or replace function public.transfer_owner(p_group_id uuid, p_new_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.lock_group_as_owner(p_group_id);
  if p_new_owner = auth.uid() then
    return; -- 이미 owner. 바꿀 것이 없다
  end if;
  if not exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_new_owner and left_at is null
  ) then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;

  -- owner는 한 명뿐인 부분 unique 인덱스 때문에 이전 owner를 먼저 내린다. 한 트랜잭션이다.
  update public.group_members set role = 'member'
   where group_id = p_group_id and user_id = auth.uid();
  update public.group_members set role = 'owner'
   where group_id = p_group_id and user_id = p_new_owner;
end
$$;
revoke execute on function public.transfer_owner(uuid, uuid) from public, anon;
grant execute on function public.transfer_owner(uuid, uuid) to authenticated;

create or replace function public.delete_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.lock_group_as_owner(p_group_id);
  perform public.delete_group_rows(p_group_id);
end
$$;
revoke execute on function public.delete_group(uuid) from public, anon;
grant execute on function public.delete_group(uuid) to authenticated;

create or replace function public.unban_member(p_group_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.lock_group_as_owner(p_group_id);
  delete from public.group_bans where group_id = p_group_id and user_id = p_user_id;
end
$$;
revoke execute on function public.unban_member(uuid, uuid) from public, anon;
grant execute on function public.unban_member(uuid, uuid) to authenticated;

-- 내보낸 멤버 목록(owner 전용). group_bans는 owner만 읽을 수 있고 프로필 닉네임은 이 함수가 붙여 준다.
create or replace function public.list_group_bans(p_group_id uuid)
returns table (user_id uuid, nickname text, avatar_url text, banned_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if not exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id = auth.uid() and m.left_at is null
  ) then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;
  if not public.is_group_owner(p_group_id) then
    raise exception using errcode = 'P0001', message = 'not_owner';
  end if;

  return query
  select b.user_id, public.nickname_of(b.user_id), p.avatar_url, b.created_at
  from public.group_bans b
  left join public.profiles p on p.id = b.user_id
  where b.group_id = p_group_id
  order by b.created_at desc, b.user_id;
end
$$;
revoke execute on function public.list_group_bans(uuid) from public, anon;
grant execute on function public.list_group_bans(uuid) to authenticated;

-- ─── M1 accept_invite: 그룹 행 잠금 뒤 차단 재확인(kick과의 경쟁 방지) ────────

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
