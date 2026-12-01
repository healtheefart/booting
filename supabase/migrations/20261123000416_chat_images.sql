-- 채팅 사진 1장(03-chat, M5 Task 13). CHAT-R5, R7, R8, R13, GRP-R14
-- 경로 규칙: 버킷 chat-images(비공개)의 '{group_id}/{message_id}.jpg'. messages.image_path도 같은 값이어야 한다.
-- messages에 열을 더하지 않으므로 chat_messages view(0413, 0415)는 다시 만들지 않는다.

-- ─── storage_deletions: 채팅 사진 버킷 허용(M1 제약 바꾸기) ─────────────

alter table public.storage_deletions drop constraint storage_deletions_bucket_check;
alter table public.storage_deletions
  add constraint storage_deletions_bucket_check check (bucket in ('records', 'avatars', 'chat-images'));

-- ─── Storage: chat-images(비공개). 2MB, image/jpeg만 ────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-images', 'chat-images', false, 2097152, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 경로의 첫 폴더(group_id)의 현재 멤버만 읽는다. uuid가 아닌 폴더는 cast 전에 거른다(case로 순서 고정).
create policy chat_images_select on storage.objects
for select to authenticated
using (
  bucket_id = 'chat-images'
  and case
        when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_group_member(((storage.foldername(name))[1])::uuid)
        else false
      end
);

-- 올리기: 본인이 owner이고, '{현재 멤버인 그룹}/{uuid}.jpg' 경로만.
-- update·delete 정책은 없다(남의 사진을 덮어쓰거나 지울 수 없다. 정리는 purge-storage가 service_role로).
create policy chat_images_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'chat-images'
  and owner = (select auth.uid())
  and case
        when name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
        then public.is_group_member(((storage.foldername(name))[1])::uuid)
        else false
      end
);

-- ─── messages: image 메시지 넣기 ──────────────────────────────────────

-- M2 정책(text만)을 넓힌다. image면 경로가 '{group_id}/{id}.jpg'와 같아야 하고 본문은 없다.
-- text에는 사진 경로를 붙일 수 없다. system은 여전히 post_system_message로만.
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
);

-- 컬럼 권한(20261123000102)에 image_path만 더한다. 표 전체 grant는 하지 않는다.
grant insert (image_path) on public.messages to authenticated;

-- ─── 그룹 삭제: chat-images 접두사도 정리 예약(GRP-R14, CHAT-R13) ──────────

-- 20261123000401 정의에 chat-images 행을 더한다. 버킷마다 '{gid}/' 접두사 한 행.
create or replace function public.delete_group_rows(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.storage_deletions (bucket, path, is_prefix)
  values ('records', p_group_id::text || '/', true),
         ('chat-images', p_group_id::text || '/', true);
  delete from public.groups where id = p_group_id;
end
$$;
revoke execute on function public.delete_group_rows(uuid) from public, anon, authenticated;

-- ─── 채팅 푸시: 사진 메시지도(CHAT-R8) ───────────────────────────────

-- 20261123000413 정의를 이어받는다. image는 text와 같은 받는 사람·title·data·thread_id이고,
-- 본문은 '닉네임: 사진을 보냈어요'(사진 내용은 알림에 싣지 않는다, 사람 결정 2026-12-01). 활동 소식 분기는 그대로.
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
      and not public.has_blocked(m.user_id, new.sender_id);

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
