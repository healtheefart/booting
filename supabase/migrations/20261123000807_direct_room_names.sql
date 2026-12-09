-- 1대1 방 나만 보는 방 이름(02-groups GRP-R22·R24, 03-chat CHAT-R8, ADR-0039). M8 Task 12
-- 이름은 참여자별로 따로 두고 본인만 읽는다. `groups.name`은 1대1 방에서 계속 null이다.
-- 쓰기는 set_direct_room_name RPC만. 표는 Realtime에 넣지 않는다(앱은 저장 뒤 다시 읽는다).
--
-- 푸시 제목: 1대1 방 푸시(채팅·활동 소식·챌린지 알림·쪽지·쪽지 답장)를 만드는 함수들은 지금처럼
-- 제목을 넣고, push_outbox BEFORE INSERT 트리거가 받는 사람(push_outbox.user_id)이 정한 이름이 있으면
-- 그것으로 바꾼다. 받는 사람 기준이라 상대가 정한 이름은 내 푸시에 쓰이지 않는다.
-- 함수 네 개(messages_after_insert_push·send_note·submit_note_reply·challenge_alarm_push)를 다시 정의하지 않으므로
-- 마이그레이션 순서(000901이 messages_after_insert_push를 다시 정의함)와 상관없이 같은 결과가 된다.

-- ─── direct_room_names ────────────────────────────────────────────────

create table public.direct_room_names (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 20 and name = btrim(name)),
  updated_at timestamptz not null default public.app_now(),
  primary key (group_id, user_id)
);
alter table public.direct_room_names enable row level security;
create index direct_room_names_user_idx on public.direct_room_names (user_id);

-- 본인 행만 읽는다. insert·update·delete 정책은 두지 않는다(RPC만).
revoke all on public.direct_room_names from public, anon, authenticated;
grant select on public.direct_room_names to authenticated;

create policy direct_room_names_select_own on public.direct_room_names
  for select to authenticated
  using (user_id = (select auth.uid()));

-- ─── set_direct_room_name ─────────────────────────────────────────────

-- 내 방 이름을 정하거나(1~20자, 앞뒤 공백 제외) 지운다(null·빈 값). 열린 1대1 방의 현재 멤버만.
create or replace function public.set_direct_room_name(p_group_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_kind text;
  v_name text;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  select g.kind into v_kind from public.groups g where g.id = p_group_id;
  if v_kind is null or not exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id = v_uid and m.left_at is null
  ) then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;
  if v_kind <> 'direct' then
    raise exception using errcode = 'P0001', message = 'direct_not_allowed';
  end if;
  if public.is_closed_direct_room(p_group_id) then
    raise exception using errcode = 'P0001', message = 'direct_closed';
  end if;

  v_name := btrim(coalesce(p_name, ''), E' \t\n\r\x0B\x0C 　﻿');
  if v_name = '' then
    delete from public.direct_room_names where group_id = p_group_id and user_id = v_uid;
    return;
  end if;
  if char_length(v_name) > 20 then
    raise exception using errcode = 'P0001', message = 'invalid_room_name';
  end if;

  insert into public.direct_room_names (group_id, user_id, name)
  values (p_group_id, v_uid, v_name)
  on conflict (group_id, user_id) do update set name = excluded.name, updated_at = public.app_now();
end
$$;
revoke execute on function public.set_direct_room_name(uuid, text) from public, anon;
grant execute on function public.set_direct_room_name(uuid, text) to authenticated;

-- ─── 푸시 제목 ────────────────────────────────────────────────────────

-- 받는 사람 p_user_id가 1대1 방 p_group_id에 정한 이름. 없거나 일반 그룹이면 null. 내부용.
create or replace function public.direct_room_name_for(p_group_id uuid, p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select n.name
  from public.direct_room_names n
  join public.groups g on g.id = n.group_id and g.kind = 'direct'
  where n.group_id = p_group_id and n.user_id = p_user_id
$$;
revoke execute on function public.direct_room_name_for(uuid, uuid) from public, anon, authenticated;

-- 방 이름을 제목으로 쓰는 푸시(GRP-R24)만 바꾼다. media_expiring·report는 그대로.
create or replace function public.push_outbox_room_title()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if new.group_id is not null
     and new.kind in ('chat', 'activity', 'challenge_alarm', 'note', 'note_reply') then
    v_name := public.direct_room_name_for(new.group_id, new.user_id);
    if v_name is not null then
      new.title := v_name;
    end if;
  end if;
  return new;
end
$$;
revoke execute on function public.push_outbox_room_title() from public, anon, authenticated;

create trigger push_outbox_room_title
  before insert on public.push_outbox
  for each row execute function public.push_outbox_room_title();
