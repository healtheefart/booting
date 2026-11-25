-- 아바타 읽기 범위를 같은 그룹 사람으로 좁힌다(AUTH-R10, 사용자 결정 2026-11-25).
-- 이전: 로그인한 모든 사용자. 이후: 폴더 uid가 본인이거나 shares_group_with(uid).
-- 폴더 이름이 uuid가 아니면 오류 없이 거부한다.
create or replace function public.avatar_folder_readable(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_folder text := (storage.foldername(p_name))[1];
  v_owner uuid;
begin
  if auth.uid() is null then
    return false;
  end if;
  if v_folder is null or v_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  v_owner := v_folder::uuid;
  return v_owner = auth.uid() or public.shares_group_with(v_owner);
end
$$;
revoke execute on function public.avatar_folder_readable(text) from public, anon;
grant execute on function public.avatar_folder_readable(text) to authenticated;

drop policy if exists avatars_select on storage.objects;
create policy avatars_select on storage.objects
for select to authenticated
using (bucket_id = 'avatars' and public.avatar_folder_readable(name));
