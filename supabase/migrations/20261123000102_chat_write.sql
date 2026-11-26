-- 채팅 쓰기 정책·읽음·채팅 알림 끄기(03-chat). CHAT-R1, R2, R7, R10, R12, R13
-- 본문 길이 check(messages_text_body: trim 후 1자 이상, 1000자 이하)와 (group_id, created_at) 인덱스는 M1에 있다.
-- group_members update 정책은 만들지 않는다. 읽음·알림 끄기는 아래 RPC(본인 행만)로만 바꾼다.

-- ─── messages 쓰기 ────────────────────────────────────────────────────

-- 앱은 text만 직접 넣는다(image는 M5에서 넓힌다). system 메시지는 post_system_message로만.
create policy messages_insert_own_text on public.messages
for insert to authenticated
with check (
  public.is_group_member(group_id)
  and sender_id = (select auth.uid())
  and type = 'text'
);

-- created_at·image_path·ref_*·system_kind는 앱이 넣을 수 없다(컬럼 권한). update·delete 정책은 없다.
revoke insert on public.messages from anon, authenticated;
grant insert (id, group_id, sender_id, type, body) on public.messages to authenticated;

-- 사람이 보낸 메시지의 시각은 서버가 정한다(순서·배지 조작 방지, CHAT-R7).
create or replace function public.messages_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.sender_id is not null then
    new.created_at := public.app_now();
  end if;
  return new;
end
$$;
revoke execute on function public.messages_before_insert() from public, anon, authenticated;

create trigger messages_before_insert
before insert on public.messages
for each row execute function public.messages_before_insert();

-- 채팅 목록 커서(created_at desc, id)용
create index messages_group_created_id_idx on public.messages (group_id, created_at desc, id);

-- ─── 읽음·채팅 알림 끄기 ──────────────────────────────────────────────

create or replace function public.mark_read(p_group_id uuid)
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
     set last_read_at = public.app_now()
   where group_id = p_group_id and user_id = v_uid and left_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;
end
$$;
revoke execute on function public.mark_read(uuid) from public, anon;
grant execute on function public.mark_read(uuid) to authenticated;

-- 채팅·활동 소식 푸시만 막는다. 찌르기·만료 예고는 막지 않는다(CHAT-R10).
create or replace function public.set_chat_muted(p_group_id uuid, p_muted boolean)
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
     set chat_muted = coalesce(p_muted, false)
   where group_id = p_group_id and user_id = v_uid and left_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;
end
$$;
revoke execute on function public.set_chat_muted(uuid, boolean) from public, anon;
grant execute on function public.set_chat_muted(uuid, boolean) to authenticated;

-- 내 현재 그룹마다 last_read_at 이후 메시지 수(CHAT-R12). 안내 메시지도 센다(#3).
-- 빼는 것: 내가 보낸 것, 내 기록의 활동 소식, 내가 만든 챌린지 안내. RLS를 그대로 따른다(invoker).
create or replace function public.unread_counts()
returns table (group_id uuid, unread int)
language sql
stable
security invoker
set search_path = ''
as $$
  select gm.group_id,
         (
           select count(*)::int
           from public.messages m
           where m.group_id = gm.group_id
             and m.created_at > gm.last_read_at
             and m.sender_id is distinct from gm.user_id
             and not (
               m.ref_type = 'record'
               and exists (select 1 from public.records r where r.id = m.ref_id and r.user_id = gm.user_id)
             )
             and not (
               m.ref_type = 'challenge'
               and exists (select 1 from public.challenges c where c.id = m.ref_id and c.created_by = gm.user_id)
             )
         ) as unread
  from public.group_members gm
  where gm.user_id = (select auth.uid()) and gm.left_at is null
$$;
revoke execute on function public.unread_counts() from public, anon;
grant execute on function public.unread_counts() to authenticated;

-- ─── Realtime ─────────────────────────────────────────────────────────
-- 호스팅에만 있는 publication이다. PGlite·로컬에 없으면 건너뛴다.
do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_catalog.pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
     )
  then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
end
$$;
