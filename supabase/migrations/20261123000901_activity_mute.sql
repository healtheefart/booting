-- 활동 소식 알림 따로 끄기(03-chat CHAT-R14·R18, 08-social SOC-R15, M9 Task 1)
-- 방마다(group_members.activity_muted) 또는 앱 전체(profiles.notify_activity)로 활동 소식 푸시를 끈다.
-- 둘 다 켜져 있을 때만 활동 소식 푸시가 간다. 채팅 알림 끄기(chat_muted)는 이제 채팅 메시지 푸시만 막는다.

-- ─── 칼럼 ───────────────────────────────────────────────────────────

alter table public.group_members
  add column activity_muted boolean not null default false;

alter table public.profiles
  add column notify_activity boolean not null default true;

-- 칼럼 update 권한은 authenticated에 주지 않는다(쓰기는 set_activity_muted·set_notify_settings만).
-- group_members_select·profiles_select 정책은 그대로라 읽을 수 있는 범위도 같다.

-- ─── 옮기기 ─────────────────────────────────────────────────────────

-- 지금까지 채팅 알림을 끈 방은 활동 소식도 꺼져 있었다. 사용자가 받던 알림이 갑자기 늘지 않게 그대로 옮긴다.
update public.group_members set activity_muted = true where chat_muted;

-- ─── 방마다 끄기(RPC) ───────────────────────────────────────────────

-- set_chat_muted(20261123000102_chat_write.sql)와 같은 모양: 본인(auth.uid())의 현재 멤버 행만 바꾼다.
create or replace function public.set_activity_muted(p_group_id uuid, p_muted boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  update public.group_members
     set activity_muted = coalesce(p_muted, false)
   where group_id = p_group_id and user_id = v_uid and left_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;
end
$$;
revoke execute on function public.set_activity_muted(uuid, boolean) from public, anon;
grant execute on function public.set_activity_muted(uuid, boolean) to authenticated;

-- ─── 발송 판정: 'activity' → notify_activity ────────────────────────

-- 20261123000802_notify_settings.sql 정의를 이어받고 'activity' 분기만 더한다.
create or replace function public.push_allowed(p_user uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select case p_kind
              when 'chat' then p.notify_chat
              when 'challenge_alarm' then p.notify_challenge
              when 'note' then p.notify_note
              when 'note_reply' then p.notify_note
              when 'activity' then p.notify_activity
              else true
            end
       from public.profiles p
      where p.id = p_user),
    true
  )
$$;
revoke execute on function public.push_allowed(uuid, text) from public, anon, authenticated;

-- ─── 알림 설정 바꾸기: 4인자 ────────────────────────────────────────

-- 3인자 판은 지운다. p_activity는 기본값 null(그대로 둠)이라 3인자로 부르던 앱 호출은
-- 앱 호출부를 고치는 M9 Task 2까지 그대로 돈다. null 인자는 그대로 둔다(다른 기기에서 바꾼 칸을 덮어쓰지 않게).
drop function public.set_notify_settings(boolean, boolean, boolean);

create function public.set_notify_settings(
  p_chat boolean,
  p_challenge boolean,
  p_note boolean,
  p_activity boolean default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  update public.profiles
     set notify_chat = coalesce(p_chat, notify_chat),
         notify_challenge = coalesce(p_challenge, notify_challenge),
         notify_note = coalesce(p_note, notify_note),
         notify_activity = coalesce(p_activity, notify_activity)
   where id = v_uid;
end
$$;
revoke execute on function public.set_notify_settings(boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.set_notify_settings(boolean, boolean, boolean, boolean) to authenticated;

-- ─── 활동 소식 푸시: activity_muted·notify_activity로 거르기(CHAT-R18) ──

-- 20261123000803_direct_rooms.sql 정의를 그대로 이어받고, 활동 소식 분기의 `not m.chat_muted`를
-- `not m.activity_muted and public.push_allowed(m.user_id, 'activity')`로 바꾼다. 채팅 분기·제목·차단 거르기·revoke 그대로.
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
      and not m.activity_muted
      and m.user_id <> v_record_user
      and not public.has_blocked(m.user_id, v_record_user)
      and public.push_allowed(m.user_id, 'activity');
  end if;
  return null;
end
$$;
revoke execute on function public.messages_after_insert_push() from public, anon, authenticated;
