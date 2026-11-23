-- 프로필과 가입 트리거(01-auth). AUTH-R3, R4, R5, R10, R11

-- updated_at 공용 트리거 함수
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := public.app_now();
  return new;
end
$$;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text null check (nickname is null or char_length(trim(nickname)) between 2 and 12),
  avatar_url text null,
  large_text boolean not null default false,
  age_confirmed_at timestamptz null,
  avatar jsonb null,
  activity_status jsonb null,
  last_seen_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- select: 본인 행만. 다른 사람(같은 그룹 멤버 포함)은 public_profiles(닉네임·아바타)로만 읽는다(AUTH-R10).
create policy profiles_select on public.profiles
for select to authenticated
using (id = (select auth.uid()));

-- update: 본인 행만. 바꿀 수 있는 컬럼은 아래 컬럼 권한으로 제한한다.
create policy profiles_update on public.profiles
for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

-- insert·delete 정책 없음(가입 트리거와 탈퇴 RPC만). 컬럼 권한: 앱이 직접 바꾸는 것은 아래 넷뿐이다.
-- id·created_at은 불변, age_confirmed_at은 complete_onboarding, activity_status는 기록 트리거가 바꾼다.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (nickname, avatar_url, large_text, last_seen_at) on public.profiles to authenticated;

-- 가입 트리거: auth.users와 같은 id로 프로필을 만든다. 닉네임과 age_confirmed_at은 온보딩에서 채운다.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- 다른 사람에게 보여 줄 프로필(id, 닉네임, 아바타). 뷰 소유자 권한으로 읽고 조건으로 거른다.
-- 지금은 본인만. groups 마이그레이션에서 같은 그룹 멤버로 넓힌다(profiles_select는 넓히지 않는다).
create view public.public_profiles
with (security_invoker = false)
as
select p.id, p.nickname, p.avatar_url
from public.profiles p
where p.id = (select auth.uid());

revoke all on public.public_profiles from public, anon, authenticated;
grant select on public.public_profiles to authenticated;

-- 온보딩 완료: 닉네임(공백 제거), 아바타, 만 14세 확인 시각을 함께 저장한다(AUTH-R4, R11).
create or replace function public.complete_onboarding(p_nickname text, p_avatar_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_nickname text := trim(p_nickname);
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  -- null이면 아래 update가 check 제약(nickname is null 허용)을 통과해 버리므로 여기서 막는다.
  if v_nickname is null or char_length(v_nickname) not between 2 and 12 then
    raise exception using errcode = 'P0001', message = 'invalid_nickname';
  end if;

  update public.profiles
     set nickname = v_nickname,
         avatar_url = p_avatar_url,
         age_confirmed_at = public.app_now()
   where id = v_uid;
end
$$;
revoke execute on function public.complete_onboarding(text, text) from public, anon;
grant execute on function public.complete_onboarding(text, text) to authenticated;

-- Storage: avatars(비공개). 경로 {user_id}/avatar.jpg. 2MB, jpeg·png만
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy avatars_select on storage.objects
for select to authenticated
using (bucket_id = 'avatars');

create policy avatars_insert on storage.objects
for insert to authenticated
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy avatars_update on storage.objects
for update to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
