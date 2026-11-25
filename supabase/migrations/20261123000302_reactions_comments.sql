-- 리액션·댓글(08-social). SOC-R1, R2, R4
-- 대상 키: target_type에 맞는 컬럼만 채운다.
--   record   → record_id
--   message  → message_id
--   day_reel → (reel_user_id, reel_challenge_id, reel_day_key)
-- group_id는 RPC가 대상에서 계산해 넣고, RLS가 이 값으로 그룹 범위를 판정한다.
-- 쓰기는 RPC(security definer)로만 한다. insert·update·delete 정책 없음.
-- M5가 덧붙일 것: 차단 제외(SOC-R6, R12), hidden_contents(SOC-R14), 탈퇴 시 author_deleted(SOC-R13)

-- ─── 테이블 ───────────────────────────────────────────────────────────

create table public.reactions (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('record', 'day_reel', 'message')),
  record_id uuid null references public.records (id) on delete cascade,
  message_id uuid null references public.messages (id) on delete cascade,
  reel_user_id uuid null references public.profiles (id) on delete cascade,
  reel_challenge_id uuid null references public.challenges (id) on delete cascade,
  reel_day_key date null,
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('thumbs_up', 'heart', 'clap', 'fire', 'laugh', 'muscle')),
  created_at timestamptz not null default now(),
  constraint reactions_target_cols check (
    (target_type = 'record' and record_id is not null and message_id is null
      and reel_user_id is null and reel_challenge_id is null and reel_day_key is null)
    or (target_type = 'message' and message_id is not null and record_id is null
      and reel_user_id is null and reel_challenge_id is null and reel_day_key is null)
    or (target_type = 'day_reel' and record_id is null and message_id is null
      and reel_user_id is not null and reel_challenge_id is not null and reel_day_key is not null)
  ),
  -- 대상별·사용자별·종류별 하나(SOC-R1). 비어 있는 대상 컬럼(null)도 같은 값으로 본다.
  constraint reactions_one_per_kind unique nulls not distinct
    (user_id, kind, target_type, record_id, message_id, reel_user_id, reel_challenge_id, reel_day_key)
);
alter table public.reactions enable row level security;
create index reactions_record_idx on public.reactions (record_id) where record_id is not null;
create index reactions_message_idx on public.reactions (message_id) where message_id is not null;
create index reactions_reel_idx on public.reactions (reel_challenge_id, reel_user_id, reel_day_key)
  where target_type = 'day_reel';
create index reactions_group_idx on public.reactions (group_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(), -- 앱이 만든 id(재시도 중복 방지 키)
  target_type text not null check (target_type in ('record', 'day_reel', 'message')),
  record_id uuid null references public.records (id) on delete cascade,
  message_id uuid null references public.messages (id) on delete cascade,
  reel_user_id uuid null references public.profiles (id) on delete cascade,
  reel_challenge_id uuid null references public.challenges (id) on delete cascade,
  reel_day_key date null,
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid null references public.profiles (id) on delete set null,
  author_deleted boolean not null default false,
  -- 앞뒤 공백(\s, 전각 U+3000, NBSP U+00A0)을 뗀 값만 저장한다(add_comment가 정규화). trim()은 ASCII 공백만 뗀다.
  body text not null check (
    char_length(body) between 1 and 300
    and body = regexp_replace(body, '^[\s\u3000\u00a0]+|[\s\u3000\u00a0]+$', '', 'g')
  ),
  created_at timestamptz not null default now(),
  deleted_at timestamptz null,
  constraint comments_target_cols check (
    (target_type = 'record' and record_id is not null and message_id is null
      and reel_user_id is null and reel_challenge_id is null and reel_day_key is null)
    or (target_type = 'message' and message_id is not null and record_id is null
      and reel_user_id is null and reel_challenge_id is null and reel_day_key is null)
    or (target_type = 'day_reel' and record_id is null and message_id is null
      and reel_user_id is not null and reel_challenge_id is not null and reel_day_key is not null)
  )
);
alter table public.comments enable row level security;
create index comments_record_idx on public.comments (record_id) where record_id is not null;
create index comments_message_idx on public.comments (message_id) where message_id is not null;
create index comments_reel_idx on public.comments (reel_challenge_id, reel_user_id, reel_day_key)
  where target_type = 'day_reel';
create index comments_group_idx on public.comments (group_id);

-- ─── RLS ──────────────────────────────────────────────────────────────

-- 대상이 속한 그룹의 현재 멤버만(SOC-R4). 나간 멤버가 남긴 것도 보인다.
create policy reactions_select on public.reactions
for select to authenticated
using (public.is_group_member(group_id));

-- 지운 댓글(deleted_at)은 보이지 않는다(SOC-R2).
create policy comments_select on public.comments
for select to authenticated
using (public.is_group_member(group_id) and deleted_at is null);

-- ─── 대상 확인 ────────────────────────────────────────────────────────

-- 대상이 올바르면 그 그룹 id를, 아니면 invalid_target. 내부 전용(RPC만 부른다).
--   record   → p_target_id만 채움, 기록이 있어야 함
--   message  → p_target_id만 채움, 메시지가 있어야 함
--   day_reel → p_target_id null, (user, challenge, day_key) 모두 채움, 그 조합의 기록이 1건 이상
create or replace function public.social_target_group(
  p_target_type text, p_target_id uuid, p_reel_user_id uuid, p_reel_challenge_id uuid, p_reel_day_key date
)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_gid uuid;
begin
  if p_target_type in ('record', 'message') then
    if p_target_id is null or p_reel_user_id is not null or p_reel_challenge_id is not null
       or p_reel_day_key is not null then
      raise exception using errcode = 'P0001', message = 'invalid_target';
    end if;
    if p_target_type = 'record' then
      select c.group_id into v_gid
      from public.records r join public.challenges c on c.id = r.challenge_id
      where r.id = p_target_id;
    else
      select m.group_id into v_gid from public.messages m where m.id = p_target_id;
    end if;
  elsif p_target_type = 'day_reel' then
    if p_target_id is not null or p_reel_user_id is null or p_reel_challenge_id is null
       or p_reel_day_key is null then
      raise exception using errcode = 'P0001', message = 'invalid_target';
    end if;
    select c.group_id into v_gid
    from public.challenges c
    where c.id = p_reel_challenge_id
      and exists (
        select 1 from public.records r
        where r.challenge_id = p_reel_challenge_id and r.user_id = p_reel_user_id and r.day_key = p_reel_day_key
      );
  end if;

  if v_gid is null then
    raise exception using errcode = 'P0001', message = 'invalid_target';
  end if;
  return v_gid;
end
$$;
revoke execute on function public.social_target_group(text, uuid, uuid, uuid, date) from public, anon, authenticated;

-- ─── RPC ──────────────────────────────────────────────────────────────

-- 리액션을 켜거나 끈다. true = 켜짐, false = 꺼짐(SOC-R1)
create or replace function public.toggle_reaction(
  p_target_type text, p_target_id uuid, p_reel_user_id uuid, p_reel_challenge_id uuid, p_reel_day_key date,
  p_kind text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_gid uuid;
  v_n int;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_kind is null or p_kind not in ('thumbs_up', 'heart', 'clap', 'fire', 'laugh', 'muscle') then
    raise exception using errcode = 'P0001', message = 'invalid_reaction';
  end if;

  v_gid := public.social_target_group(p_target_type, p_target_id, p_reel_user_id, p_reel_challenge_id, p_reel_day_key);
  if not public.is_group_member(v_gid) then
    raise exception using errcode = 'P0001', message = 'not_member';
  end if;

  delete from public.reactions
  where user_id = v_uid and kind = p_kind and target_type = p_target_type
    and record_id is not distinct from (case when p_target_type = 'record' then p_target_id end)
    and message_id is not distinct from (case when p_target_type = 'message' then p_target_id end)
    and reel_user_id is not distinct from p_reel_user_id
    and reel_challenge_id is not distinct from p_reel_challenge_id
    and reel_day_key is not distinct from p_reel_day_key;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    return false;
  end if;

  insert into public.reactions
    (target_type, record_id, message_id, reel_user_id, reel_challenge_id, reel_day_key, group_id, user_id, kind)
  values (
    p_target_type,
    case when p_target_type = 'record' then p_target_id end,
    case when p_target_type = 'message' then p_target_id end,
    p_reel_user_id, p_reel_challenge_id, p_reel_day_key,
    v_gid, v_uid, p_kind
  )
  on conflict on constraint reactions_one_per_kind do nothing; -- 동시 요청이 먼저 넣었으면 켜진 상태 그대로
  return true;
end
$$;
revoke execute on function public.toggle_reaction(text, uuid, uuid, uuid, date, text) from public, anon;
grant execute on function public.toggle_reaction(text, uuid, uuid, uuid, date, text) to authenticated;

-- 댓글을 남긴다(SOC-R2). body는 앞뒤 공백(\s, U+3000, U+00A0)을 뗀 뒤 1~300자.
-- 같은 p_id 재요청: 작성자·대상이 같으면 기존 id를 돌려주고, 다르면 invalid_comment. 기존 행은 갱신하지 않는다.
-- 지운 댓글의 p_id를 다시 보내도 기존 id를 돌려준다(멱등). 그 행은 지운 상태(deleted_at) 그대로 남는다.
create or replace function public.add_comment(
  p_id uuid, p_target_type text, p_target_id uuid, p_reel_user_id uuid, p_reel_challenge_id uuid,
  p_reel_day_key date, p_body text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_record_id uuid := case when p_target_type = 'record' then p_target_id end;
  v_message_id uuid := case when p_target_type = 'message' then p_target_id end;
  v_body text := regexp_replace(p_body, '^[\s\u3000\u00a0]+|[\s\u3000\u00a0]+$', '', 'g');
  v_gid uuid;
  v_existing public.comments;
  v_inserted uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  -- 재요청 확인(insert가 충돌한 뒤에도 같은 판정을 한 번 더 한다)
  for i in 1..2 loop
    select * into v_existing from public.comments where id = v_id;
    if found then
      if v_existing.user_id is distinct from v_uid
         or v_existing.target_type is distinct from p_target_type
         or v_existing.record_id is distinct from v_record_id
         or v_existing.message_id is distinct from v_message_id
         or v_existing.reel_user_id is distinct from p_reel_user_id
         or v_existing.reel_challenge_id is distinct from p_reel_challenge_id
         or v_existing.reel_day_key is distinct from p_reel_day_key then
        raise exception using errcode = 'P0001', message = 'invalid_comment';
      end if;
      return v_id;
    end if;
    exit when i = 2;

    v_gid := public.social_target_group(p_target_type, p_target_id, p_reel_user_id, p_reel_challenge_id, p_reel_day_key);
    if not public.is_group_member(v_gid) then
      raise exception using errcode = 'P0001', message = 'not_member';
    end if;
    if v_body is null or char_length(v_body) not between 1 and 300 then
      raise exception using errcode = 'P0001', message = 'invalid_comment';
    end if;

    insert into public.comments
      (id, target_type, record_id, message_id, reel_user_id, reel_challenge_id, reel_day_key, group_id, user_id, body)
    values (
      v_id, p_target_type, v_record_id, v_message_id, p_reel_user_id, p_reel_challenge_id, p_reel_day_key,
      v_gid, v_uid, v_body
    )
    on conflict (id) do nothing
    returning id into v_inserted;
    if v_inserted is not null then
      return v_inserted;
    end if;
  end loop;

  raise exception using errcode = 'P0001', message = 'invalid_comment';
end
$$;
revoke execute on function public.add_comment(uuid, text, uuid, uuid, uuid, date, text) from public, anon;
grant execute on function public.add_comment(uuid, text, uuid, uuid, uuid, date, text) to authenticated;

-- 내 댓글을 지운다(deleted_at). 작성자가 아니거나 작성자가 없는(user_id null) 댓글은 not_author(SOC-R2)
create or replace function public.delete_comment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_author uuid;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  select user_id into v_author from public.comments where id = p_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'invalid_comment';
  end if;
  if v_author is distinct from v_uid then
    raise exception using errcode = 'P0001', message = 'not_author';
  end if;

  update public.comments
     set deleted_at = coalesce(deleted_at, public.app_now())
   where id = p_id;
end
$$;
revoke execute on function public.delete_comment(uuid) from public, anon;
grant execute on function public.delete_comment(uuid) to authenticated;
