-- 쪽지(12-notes NOTE-R1~R12, 03-chat CHAT-R16, 08-social SOC-R13). M8 Task 7, ADR-0033
-- 채팅방에서 고른 사람에게 짧은 글을 보내고, 받은 사람은 앱 카메라로 찍은 3초 영상으로 한 번 답한다.
-- 쓰기는 모두 RPC(send_note, submit_note_reply)로만 한다. 표에는 select 권한만 준다.
-- 답장 영상은 records 버킷의 '<room_id>/notes/<note_id>/<recipient_id>-<client_id>.mp4'에 둔다.
-- 첫 폴더가 방 id라 기존 읽기 정책(records_objects_select, 같은 방 현재 멤버)과 그룹 삭제 접두사 정리를 그대로 쓴다.

-- ─── 표 ────────────────────────────────────────────────────────────────

-- 앞뒤 공백으로 보는 글자. messages_text_body(20261123000110)와 같은 집합이다.
-- (공백, 탭, 줄바꿈, CR, 세로 탭, 폼 피드, NBSP, 전각 공백, BOM)

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.groups (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  audience text not null check (audience in ('all', 'some', 'direct')),
  created_at timestamptz not null,
  expires_at timestamptz not null,
  message_id uuid null references public.messages (id) on delete set null,
  constraint notes_body_check check (
    char_length(body) <= 50
    and char_length(btrim(body, E' \t\n\r\x0B\x0C 　﻿')) >= 1
  ),
  constraint notes_expires_24h check (expires_at = created_at + interval '24 hours')
);
alter table public.notes enable row level security;
create index notes_room_idx on public.notes (room_id, created_at);
create index notes_sender_idx on public.notes (sender_id, created_at);

create table public.note_recipients (
  note_id uuid not null references public.notes (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  client_id uuid null unique,
  video_path text null,
  memo text null,
  captured_at timestamptz null,
  replied_at timestamptz null,
  reply_message_id uuid null references public.messages (id) on delete set null,
  -- 1년 보관이 지나 영상 파일만 지운 시각(NOTE-R10, expire_record_media)
  media_expired_at timestamptz null,
  primary key (note_id, recipient_id),
  constraint note_recipients_memo_check check (
    memo is null
    or (char_length(memo) <= 40 and char_length(btrim(memo, E' \t\n\r\x0B\x0C 　﻿')) >= 1)
  ),
  -- 답한 행은 client_id·촬영 시각이 함께 있다. 영상 경로는 보관 기간이 지나면 null이 된다.
  constraint note_recipients_reply_shape check (
    (replied_at is null and client_id is null and captured_at is null and video_path is null and memo is null)
    or (replied_at is not null and client_id is not null and captured_at is not null)
  )
);
alter table public.note_recipients enable row level security;
create index note_recipients_recipient_idx on public.note_recipients (recipient_id);

-- ─── messages: 쪽지·답장 종류 ──────────────────────────────────────────

-- 20261123000003의 인라인 check(이름 자동: messages_type_check)에 쪽지·답장을 더한다.
alter table public.messages drop constraint messages_type_check;
alter table public.messages add constraint messages_type_check
  check (type in ('text', 'image', 'system', 'note', 'note_reply'));

-- 쪽지가 지워지면(탈퇴, SOC-R13) 그 쪽지 메시지와 답장 메시지도 함께 지운다.
alter table public.messages add column note_id uuid null references public.notes (id) on delete cascade;
alter table public.messages add constraint messages_note_id_check
  check ((type in ('note', 'note_reply')) = (note_id is not null));
create index messages_note_idx on public.messages (note_id) where note_id is not null;

-- 앱 insert 정책(messages_insert_own_text, 최신 20261123000803)은 text·image만 허용하고
-- note_id 칼럼 insert 권한도 주지 않는다. 쪽지·답장 메시지는 RPC만 넣는다.

-- view chat_messages는 m.*가 만든 때의 칼럼으로 고정되므로 20261123000704 정의를 그대로 다시 만든다.
drop view public.chat_messages;
create view public.chat_messages
with (security_invoker = true)
as
select m.*,
       (
         public.is_blocked_by_me(m.sender_id)
         or (m.type = 'system' and m.system_kind = 'activity' and m.ref_type = 'record'
             and public.is_blocked_record_owner(m.ref_id))
       ) as is_blocked_sender
from public.messages m;
revoke all on public.chat_messages from public, anon, authenticated;
grant select on public.chat_messages to authenticated;

-- ─── 읽기 권한(NOTE-R11) ───────────────────────────────────────────────

-- 쪽지가 올라간 방의 현재 멤버만 읽는다. 일부 쪽지는 1대1 방에 있으므로 두 사람만 읽는다.
revoke all on public.notes from anon, authenticated;
revoke all on public.note_recipients from anon, authenticated;
grant select on public.notes to authenticated;
grant select on public.note_recipients to authenticated;

create policy notes_select on public.notes
for select to authenticated
using (public.is_group_member(room_id));

-- 신고로 숨긴 답장(답장 메시지가 숨김, SOC-R5·R14)은 답한 본인 말고는 행째 보이지 않는다.
-- 행에 영상 경로·메모가 있어 messages_select와 같은 숨김을 따라야 한다(답장 메시지만 숨기면 이 표로 영상이 다시 보인다).
create policy note_recipients_select on public.note_recipients
for select to authenticated
using (
  exists (select 1 from public.notes n where n.id = note_id and public.is_group_member(n.room_id))
  and (
    recipient_id = (select auth.uid())
    or reply_message_id is null
    or not public.is_hidden_for_me('message', reply_message_id)
  )
);

-- ─── 푸시 종류 ─────────────────────────────────────────────────────────

-- 최신 정의 20261123000804에 쪽지·답장을 더한다.
alter table public.push_outbox drop constraint push_outbox_kind_check;
alter table public.push_outbox add constraint push_outbox_kind_check
  check (kind in ('chat', 'activity', 'media_expiring', 'report', 'challenge_alarm', 'note', 'note_reply'));

-- ─── Storage: 답장 영상 올리기(NOTE-R5, R11) ───────────────────────────

-- '<room_id>/notes/<note_id>/<auth.uid()>-<client_id>.mp4'이고, 내가 그 쪽지의 받는 사람이며 아직 답하지 않았고
-- 그 방의 현재 멤버일 때만 참. 답한 뒤에는 덮어쓸 수 없다(답장 행에 경로가 저장됨).
create or replace function public.note_reply_object_path_ok(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uuid constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  v_parts text[];
begin
  if auth.uid() is null or p_name is null
     or p_name !~ ('^' || v_uuid || '/notes/' || v_uuid || '/' || v_uuid || '-' || v_uuid || '\.mp4$') then
    return false;
  end if;
  v_parts := string_to_array(p_name, '/');
  return left(v_parts[4], 36) = auth.uid()::text
     and public.is_group_member(v_parts[1]::uuid)
     and exists (
       select 1
       from public.notes n
       join public.note_recipients nr on nr.note_id = n.id
       where n.id = v_parts[3]::uuid
         and n.room_id = v_parts[1]::uuid
         and nr.recipient_id = auth.uid()
         and nr.replied_at is null
     );
end
$$;
revoke execute on function public.note_reply_object_path_ok(text) from public, anon;
grant execute on function public.note_reply_object_path_ok(text) to authenticated;

create policy note_replies_objects_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'records'
  and owner = (select auth.uid())
  and public.note_reply_object_path_ok(name)
);

-- 재시도 업로드(덮어쓰기)용. 본인이 올린 파일이고 아직 답장이 저장되지 않았을 때만.
create policy note_replies_objects_update on storage.objects
for update to authenticated
using (
  bucket_id = 'records'
  and owner = (select auth.uid())
  and public.note_reply_object_path_ok(name)
)
with check (
  bucket_id = 'records'
  and owner = (select auth.uid())
  and public.note_reply_object_path_ok(name)
);

-- ─── 보내기(NOTE-R1~R4, R9, R12) ──────────────────────────────────────

-- p_recipient_ids가 null이면 그룹 채팅의 "전체"(보내는 순간 현재 멤버, 본인 제외).
-- 1대1 방에서는 상대가 받는 사람이다(null 또는 상대 한 명만 받는다).
-- 결과: { sent: uuid[], skipped: [{ user_id, reason: 'pending' | 'daily_limit' }] }
-- 차단(결정 M8-쪽지 차단 숨김 C, ADR-0038): 채팅 차단처럼 다룬다.
--   받는 사람이 보낸 사람을 차단했으면 쪽지를 평소처럼 만들고 제한(NOTE-R9)에도 센다. 접어 보이기는 앱,
--   푸시는 create_note, 답장 거부는 submit_note_reply가 맡는다.
--   보낸 사람이 받는 사람을 차단했거나, 일부 쪽지에서 열린 1대1 방이 없는데 받는 사람이 보낸 사람을 차단해
--   방을 만들 수 없으면 sent에만 넣고 쪽지를 만들지 않는다(차단 사실을 알리지 않음, SOC-R12).
-- 전체·1대1은 그 방에 쪽지 하나, 일부는 받는 사람마다 1대1 방(ensure_direct_room)에 쪽지 하나.
create or replace function public.send_note(p_room_id uuid, p_body text, p_recipient_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := public.app_now();
  v_today date := public.day_key_of(public.app_now());
  v_body text;
  v_kind text;
  v_audience text;
  v_candidates uuid[];
  v_allowed uuid[] := '{}';
  v_sent uuid[] := '{}';
  v_skipped jsonb := '[]'::jsonb;
  v_r uuid;
  v_room uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  v_body := btrim(coalesce(p_body, ''), E' \t\n\r\x0B\x0C 　﻿');
  if char_length(v_body) < 1 or char_length(v_body) > 50 then
    raise exception using errcode = 'P0001', message = 'invalid_note_body';
  end if;

  select g.kind into v_kind from public.groups g where g.id = p_room_id;
  if v_kind is null or not exists (
    select 1 from public.group_members m
    where m.group_id = p_room_id and m.user_id = v_uid and m.left_at is null
  ) then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;
  if public.is_closed_direct_room(p_room_id) then
    raise exception using errcode = 'P0001', message = 'direct_closed';
  end if;

  -- 받는 사람 후보: 지금 그 방의 현재 멤버(본인 제외)
  if v_kind = 'direct' then
    v_audience := 'direct';
    select array_agg(m.user_id) into v_candidates
    from public.group_members m
    where m.group_id = p_room_id and m.left_at is null and m.user_id <> v_uid;
    if p_recipient_ids is not null and p_recipient_ids is distinct from v_candidates then
      raise exception using errcode = 'P0001', message = 'invalid_recipients';
    end if;
  elsif p_recipient_ids is null then
    v_audience := 'all';
    select array_agg(m.user_id order by m.user_id) into v_candidates
    from public.group_members m
    where m.group_id = p_room_id and m.left_at is null and m.user_id <> v_uid;
  else
    v_audience := 'some';
    if cardinality(p_recipient_ids) = 0
       or array_position(p_recipient_ids, null) is not null
       or v_uid = any (p_recipient_ids)
       or (select count(distinct x) from unnest(p_recipient_ids) x) <> cardinality(p_recipient_ids)
       or exists (
         select 1 from unnest(p_recipient_ids) x
         where not exists (
           select 1 from public.group_members m
           where m.group_id = p_room_id and m.user_id = x and m.left_at is null
         )
       ) then
      raise exception using errcode = 'P0001', message = 'invalid_recipients';
    end if;
    v_candidates := p_recipient_ids;
  end if;
  if v_candidates is null or cardinality(v_candidates) = 0 then
    raise exception using errcode = 'P0001', message = 'invalid_recipients';
  end if;

  -- 같은 보낸 사람의 보내기를 줄 세워 제한(NOTE-R9) 판정이 동시 호출로 새지 않게 한다.
  perform pg_advisory_xact_lock(hashtext('note_sender:' || v_uid::text));

  foreach v_r in array v_candidates loop
    if public.has_blocked(v_uid, v_r) then
      v_sent := v_sent || v_r;
    elsif exists (
      select 1 from public.notes n
      join public.note_recipients nr on nr.note_id = n.id
      where n.sender_id = v_uid and nr.recipient_id = v_r
        and nr.replied_at is null and n.expires_at > v_now
    ) then
      v_skipped := v_skipped || jsonb_build_object('user_id', v_r, 'reason', 'pending');
    elsif (
      select count(*) from public.notes n
      join public.note_recipients nr on nr.note_id = n.id
      where n.sender_id = v_uid and nr.recipient_id = v_r
        and public.day_key_of(n.created_at) = v_today
    ) >= 10 then
      v_skipped := v_skipped || jsonb_build_object('user_id', v_r, 'reason', 'daily_limit');
    else
      v_sent := v_sent || v_r;
      v_allowed := v_allowed || v_r;
    end if;
  end loop;

  if cardinality(v_allowed) > 0 then
    if v_audience = 'some' then
      foreach v_r in array v_allowed loop
        -- ensure_direct_room은 열린 방이 없을 때 상대가 나를 차단했으면 방을 만들지 않는다.
        if public.has_blocked(v_r, v_uid) and not exists (
          select 1 from public.direct_rooms d
          where d.user_low = least(v_uid, v_r) and d.user_high = greatest(v_uid, v_r) and d.closed_at is null
        ) then
          continue;
        end if;
        v_room := public.ensure_direct_room(v_r);
        perform public.create_note(v_room, v_uid, v_body, 'some', array[v_r], v_now);
      end loop;
    else
      perform public.create_note(p_room_id, v_uid, v_body, v_audience, v_allowed, v_now);
    end if;
  end if;

  return jsonb_build_object('sent', to_jsonb(v_sent), 'skipped', v_skipped);
end
$$;
revoke execute on function public.send_note(uuid, text, uuid[]) from public, anon;
grant execute on function public.send_note(uuid, text, uuid[]) to authenticated;

-- 쪽지 하나를 만든다(내부용): 쪽지 행, 받는 사람 행, 채팅의 note 메시지, 받는 사람 푸시(NOTE-R4).
-- 푸시는 방마다의 채팅 알림 끄기와 상관없고, 내 설정의 쪽지 알림(push_allowed 'note')만 따른다.
-- 보낸 사람을 차단한 받는 사람에게는 푸시하지 않는다(채팅 푸시와 같음, ADR-0038).
-- note 메시지는 messages_after_insert_push가 푸시하지 않는다(text·image·활동 소식만, CHAT-R16).
create or replace function public.create_note(
  p_room_id uuid, p_sender uuid, p_body text, p_audience text, p_recipients uuid[], p_now timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note uuid := gen_random_uuid();
  v_msg uuid;
  v_nick text := public.nickname_of(p_sender);
  v_room_name text;
begin
  insert into public.notes (id, room_id, sender_id, body, audience, created_at, expires_at)
  values (v_note, p_room_id, p_sender, p_body, p_audience, p_now, p_now + interval '24 hours');

  insert into public.note_recipients (note_id, recipient_id)
  select v_note, r from unnest(p_recipients) r;

  insert into public.messages (group_id, sender_id, type, body, note_id)
  values (p_room_id, p_sender, 'note', p_body, v_note)
  returning id into v_msg;
  update public.notes set message_id = v_msg where id = v_note;

  select g.name into v_room_name from public.groups g where g.id = p_room_id;
  insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data, thread_id)
  select r, p_room_id, 'note', v_msg, coalesce(v_room_name, v_nick),
         v_nick || '님의 쪽지: ' || public.push_preview(p_body),
         jsonb_build_object('kind', 'note', 'noteId', v_note, 'roomId', p_room_id),
         'group:' || p_room_id
  from unnest(p_recipients) r
  where public.push_allowed(r, 'note')
    and not public.has_blocked(r, p_sender);
  return v_note;
end
$$;
revoke execute on function public.create_note(uuid, uuid, text, text, uuid[], timestamptz) from public, anon, authenticated;

-- ─── 답장(NOTE-R5~R8) ──────────────────────────────────────────────────

-- 받는 사람 본인만, 한 번만. 같은 client_id로 다시 부르면 같은 답장 메시지 id를 돌려준다(대기열 재시도, 원칙 11).
-- 기한은 찍은 시각으로 판단한다: captured_at <= expires_at 이고 app_now() <= captured_at + 24시간.
-- 찍은 시각은 쪽지보다 앞서거나 지금보다 뒤일 수 없다(기기 시계 오차 5분까지, REC-R13과 같은 폭).
-- 보낸 사람·받는 사람이 그 방의 현재 멤버가 아니거나, 닫힌 1대1 방이거나, 어느 쪽이든 차단했으면 note_unavailable.
create or replace function public.submit_note_reply(
  p_note_id uuid, p_client_id uuid, p_video_path text, p_memo text, p_captured_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := public.app_now();
  v_note public.notes%rowtype;
  v_nr public.note_recipients%rowtype;
  v_memo text;
  v_msg uuid;
  v_nick text;
  v_room_name text;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_client_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_client_id';
  end if;

  select * into v_nr from public.note_recipients
  where note_id = p_note_id and recipient_id = v_uid
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'note_not_found';
  end if;

  -- 다른 답장에 이미 쓴 client_id는 받지 않는다(같은 답장의 재시도만 같은 결과)
  if exists (
    select 1 from public.note_recipients
    where client_id = p_client_id and not (note_id = p_note_id and recipient_id = v_uid)
  ) then
    raise exception using errcode = 'P0001', message = 'invalid_client_id';
  end if;

  if v_nr.replied_at is not null then
    if v_nr.client_id = p_client_id then
      return v_nr.reply_message_id;
    end if;
    raise exception using errcode = 'P0001', message = 'note_already_replied';
  end if;

  select * into v_note from public.notes where id = p_note_id;

  if p_video_path is null
     or p_video_path <> v_note.room_id::text || '/notes/' || v_note.id::text || '/'
                       || v_uid::text || '-' || p_client_id::text || '.mp4' then
    raise exception using errcode = 'P0001', message = 'invalid_media_path';
  end if;

  if p_captured_at is null
     or p_captured_at > v_now + interval '5 minutes'
     or p_captured_at < v_note.created_at - interval '5 minutes' then
    raise exception using errcode = 'P0001', message = 'invalid_captured_at';
  end if;
  if p_captured_at > v_note.expires_at or v_now > p_captured_at + interval '24 hours' then
    raise exception using errcode = 'P0001', message = 'note_expired';
  end if;

  if public.is_closed_direct_room(v_note.room_id)
     or not exists (
       select 1 from public.group_members m
       where m.group_id = v_note.room_id and m.user_id = v_uid and m.left_at is null
     )
     or not exists (
       select 1 from public.group_members m
       where m.group_id = v_note.room_id and m.user_id = v_note.sender_id and m.left_at is null
     )
     or public.has_blocked(v_uid, v_note.sender_id)
     or public.has_blocked(v_note.sender_id, v_uid) then
    raise exception using errcode = 'P0001', message = 'note_unavailable';
  end if;

  -- 메모: 앞뒤 공백을 지우고 비면 없음, 40자 넘으면 거부(REC-R18과 같은 규칙)
  v_memo := nullif(btrim(coalesce(p_memo, ''), E' \t\n\r\x0B\x0C 　﻿'), '');
  if v_memo is not null and char_length(v_memo) > 40 then
    raise exception using errcode = 'P0001', message = 'invalid_memo';
  end if;

  insert into public.messages (group_id, sender_id, type, body, note_id)
  values (v_note.room_id, v_uid, 'note_reply', null, v_note.id)
  returning id into v_msg;

  begin
    update public.note_recipients
       set client_id = p_client_id, video_path = p_video_path, memo = v_memo,
           captured_at = p_captured_at, replied_at = v_now, reply_message_id = v_msg
     where note_id = p_note_id and recipient_id = v_uid;
  exception when unique_violation then
    -- 같은 client_id를 다른 쪽지 답장에 동시에 쓴 경우(유일 제약이 마지막 방어선)
    raise exception using errcode = 'P0001', message = 'invalid_client_id';
  end;

  -- 푸시(NOTE-R8): 보낸 사람에게 답장 푸시 하나(쪽지 알림 설정만 따름).
  v_nick := public.nickname_of(v_uid);
  select g.name into v_room_name from public.groups g where g.id = v_note.room_id;
  insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data, thread_id)
  select v_note.sender_id, v_note.room_id, 'note_reply', v_msg, coalesce(v_room_name, v_nick),
         v_nick || '님이 답장했어요',
         jsonb_build_object('kind', 'note_reply', 'noteId', v_note.id, 'roomId', v_note.room_id),
         'group:' || v_note.room_id
  where public.push_allowed(v_note.sender_id, 'note_reply');

  -- 전체 쪽지의 답장은 그룹 채팅에 올라가므로 보낸 사람·답한 사람을 뺀 멤버에게 채팅 푸시 규칙(CHAT-R8, R10)으로 보낸다.
  if v_note.audience = 'all' then
    insert into public.push_outbox (user_id, group_id, kind, message_id, title, body, data, thread_id)
    select m.user_id, v_note.room_id, 'chat', v_msg, coalesce(v_room_name, v_nick),
           v_nick || '님이 답장했어요',
           jsonb_build_object('kind', 'chat', 'groupId', v_note.room_id),
           'group:' || v_note.room_id
    from public.group_members m
    where m.group_id = v_note.room_id
      and m.left_at is null
      and not m.chat_muted
      and m.user_id <> v_uid
      and m.user_id <> v_note.sender_id
      and not public.has_blocked(m.user_id, v_uid)
      and public.push_allowed(m.user_id, 'chat');
  end if;

  return v_msg;
end
$$;
revoke execute on function public.submit_note_reply(uuid, uuid, text, text, timestamptz) from public, anon;
grant execute on function public.submit_note_reply(uuid, uuid, text, text, timestamptz) to authenticated;

-- ─── 보관: 답장 영상도 1년 뒤 지움(NOTE-R10) ──────────────────────────

-- 20261123000404 정의에 답장 영상 정리를 더한다. 기준은 찍은 시각(captured_at) + 1년.
-- 영상 파일만 지우고 답장 행·메시지·쪽지 글은 남긴다. notify_media_expiring(REC-R17)은 records만 보므로 답장 영상은 알림에 들지 않는다.
-- 돌려주는 값은 정리한 기록 수 + 답장 수다.
create or replace function public.expire_record_media()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_count int;
  v_replies int;
begin
  with due as (
    select r.id, r.video_path, r.thumb_path
    from public.records r
    where r.captured_at < v_now - interval '1 year'
      and r.media_expired_at is null
    for update
  ),
  queued as (
    insert into public.storage_deletions (bucket, path, is_prefix)
    select 'records', p, false
    from due, lateral (values (due.video_path), (due.thumb_path)) as t (p)
    where p is not null
    returning 1
  ),
  upd as (
    update public.records r
       set video_path = null, thumb_path = null, media_expired_at = v_now
      from due
     where r.id = due.id
    returning 1
  )
  select count(*)::int into v_count from upd;

  with due as (
    select nr.note_id, nr.recipient_id, nr.video_path
    from public.note_recipients nr
    where nr.replied_at is not null
      and nr.captured_at < v_now - interval '1 year'
      and nr.media_expired_at is null
    for update
  ),
  queued as (
    insert into public.storage_deletions (bucket, path, is_prefix)
    select 'records', due.video_path, false
    from due
    where due.video_path is not null
    returning 1
  ),
  upd as (
    update public.note_recipients nr
       set video_path = null, media_expired_at = v_now
      from due
     where nr.note_id = due.note_id and nr.recipient_id = due.recipient_id
    returning 1
  )
  select count(*)::int into v_replies from upd;

  return v_count + v_replies;
end
$$;
revoke execute on function public.expire_record_media() from public, anon, authenticated;
grant execute on function public.expire_record_media() to service_role;

-- ─── 탈퇴: 보낸 쪽지와 찍은 답장 영상 지움(NOTE-R12, SOC-R13) ─────────────

-- 20261123000801 정의에 "2-1. 쪽지" 단계만 더한다.
-- 보낸 쪽지를 지우면 그 쪽지 메시지·답장 메시지·받는 사람 행이 cascade로 지워지므로, 거기 달린 답장 영상 파일도 정리 예약한다.
-- 내가 찍은 답장은 영상 파일을 정리 예약하고 답장 메시지와 받는 사람 행을 지운다.
create or replace function public.delete_account_data(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gid uuid;
  v_role text;
begin
  if p_user_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_user';
  end if;

  -- 1. 그룹: 나가기(leave_group)와 같은 잠금 순서로 동시 나가기·수락과 줄을 맞춘다.
  for v_gid in
    select gm.group_id from public.group_members gm
    where gm.user_id = p_user_id and gm.left_at is null
    order by gm.group_id
  loop
    perform 1 from public.groups where id = v_gid for update;
    select role into v_role
    from public.group_members
    where group_id = v_gid and user_id = p_user_id and left_at is null;
    continue when v_role is null; -- 잠그는 사이에 나갔거나 그룹이 지워졌다

    if not exists (
      select 1 from public.group_members
      where group_id = v_gid and left_at is null and user_id <> p_user_id
    ) then
      perform public.delete_group_rows(v_gid);
    else
      delete from public.group_members where group_id = v_gid and user_id = p_user_id;
      if v_role = 'owner' then
        perform public.succeed_owner(v_gid);
      end if;
    end if;
  end loop;

  -- 2-1. 쪽지(NOTE-R12). 보낸 쪽지에 달린 답장 영상과 내가 찍은 답장 영상 파일을 정리 예약한다.
  insert into public.storage_deletions (bucket, path)
  select 'records', nr.video_path
  from public.note_recipients nr
  join public.notes n on n.id = nr.note_id
  where (n.sender_id = p_user_id or nr.recipient_id = p_user_id)
    and nr.video_path is not null;

  delete from public.notes where sender_id = p_user_id;

  delete from public.messages m
   where m.type = 'note_reply' and m.sender_id = p_user_id;
  delete from public.note_recipients where recipient_id = p_user_id;

  -- 2. 기록. 활동 소식은 기록 id로 찾으므로 기록보다 먼저 지운다(결정 M5-Q5 #22). 입장·나감·방장 notice는 남긴다.
  delete from public.messages m
   where m.type = 'system' and m.system_kind = 'activity' and m.ref_type = 'record'
     and m.ref_id in (select r.id from public.records r where r.user_id = p_user_id);

  insert into public.storage_deletions (bucket, path)
  select 'records', p
  from public.records r
  cross join lateral unnest(array[r.video_path, r.thumb_path]) p
  where r.user_id = p_user_id and p is not null;

  -- 기록이 모두 지워지므로 탈퇴자의 하루 영상은 모두 비게 된다(REC-R12, 결정 M5-Q8 #23).
  delete from public.reactions where target_type = 'day_reel' and reel_user_id = p_user_id;

  delete from public.records where user_id = p_user_id;

  -- 아바타({uid}/avatar.jpg). 프로필이 남아 있을 때만 넣어 두 번째 호출에서 같은 행이 또 생기지 않게 한다.
  insert into public.storage_deletions (bucket, path, is_prefix)
  select 'avatars', p_user_id::text || '/', true
  where exists (select 1 from public.profiles where id = p_user_id);

  -- 3. 메시지는 남기고 작성자만 지운다
  update public.messages set sender_id = null, author_deleted = true where sender_id = p_user_id;

  -- 4. 사람에 딸린 행
  delete from public.reactions where user_id = p_user_id;
  delete from public.blocks where p_user_id in (blocker_id, blocked_id);
  delete from public.reports where reporter_id = p_user_id;
  delete from public.push_tokens where user_id = p_user_id;
  delete from public.challenge_participants where user_id = p_user_id;
  delete from public.group_members where user_id = p_user_id;
  delete from public.group_bans where user_id = p_user_id;

  -- 5. 만든 챌린지는 남긴다. 프로필을 지운다(push_outbox 등 남은 프로필 참조는 cascade·set null)
  update public.challenges set created_by = null where created_by = p_user_id;
  delete from public.profiles where id = p_user_id;
end
$$;
revoke execute on function public.delete_account_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid) to service_role;
