-- 알림 종류별 설정(08-social SOC-R15, 03-chat CHAT-R8, M8 Task 2)
-- 내 설정에서 채팅·챌린지·쪽지 알림을 종류별로 켜고 끈다. 기본은 모두 켜짐.
-- 활동 소식('activity')은 이 설정과 상관없이 push_allowed가 true를 돌려준다(활동 소식 끄기는 따로 다룬다).

-- ─── 칼럼 ───────────────────────────────────────────────────────────

alter table public.profiles
  add column notify_chat boolean not null default true,
  add column notify_challenge boolean not null default true,
  add column notify_note boolean not null default true;

-- 칼럼 update 권한은 authenticated에 주지 않는다(쓰기는 set_notify_settings만).
-- profiles_select는 본인 행만이라 다른 사람의 설정은 읽을 수 없고, public_profiles 뷰는 바꾸지 않는다.

-- ─── 발송 판정 ──────────────────────────────────────────────────────

-- 받는 사람이 그 종류의 푸시를 받기로 했는지. 발송 함수(security definer) 안에서만 쓴다.
-- 'chat'→notify_chat, 'challenge_alarm'→notify_challenge, 'note'|'note_reply'→notify_note, 그 밖→true.
-- 프로필 행이 없으면 true(칼럼 기본값과 같게 본다). 프로필은 auth.users 삭제와 함께 지워지므로
-- 행이 없으면 push_tokens도 없어 실제로 보낼 기기가 없다. 판정을 기본값에 맞춰 두어 설정이 없는 것을 "끔"으로 오해하지 않게 한다.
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
              else true
            end
       from public.profiles p
      where p.id = p_user),
    true
  )
$$;
revoke execute on function public.push_allowed(uuid, text) from public, anon, authenticated;

-- ─── 설정 바꾸기(RPC) ───────────────────────────────────────────────

-- 본인(auth.uid()) 행만 바꾼다. null 인자는 그대로 둔다: 앱이 한 칸만 바꿔도
-- 다른 기기에서 바꾼 다른 칸을 덮어쓰지 않게 한다.
create or replace function public.set_notify_settings(p_chat boolean, p_challenge boolean, p_note boolean)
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
         notify_note = coalesce(p_note, notify_note)
   where id = v_uid;
end
$$;
revoke execute on function public.set_notify_settings(boolean, boolean, boolean) from public, anon;
grant execute on function public.set_notify_settings(boolean, boolean, boolean) to authenticated;

-- ─── 채팅 푸시: notify_chat을 끈 사람 빼기(CHAT-R8) ─────────────────

-- 20261123000416_chat_images.sql 정의를 그대로 이어받고, text·image(chat) 분기에
-- `and public.push_allowed(m.user_id, 'chat')` 한 줄만 더한다. 활동 소식 분기는 그대로.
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
    select m.user_id, new.group_id, 'chat', new.id, v_group_name,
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
    select m.user_id, new.group_id, 'activity', new.id, v_group_name,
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
