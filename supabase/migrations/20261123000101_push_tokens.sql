-- 기기별 푸시 토큰(01-auth). AUTH-R7, R9, R10
-- 본인만 읽고 쓴다. 다른 멤버에게 보이는 view·RPC에 넣지 않는다. 발송은 send-push(service_role)가 읽는다.

create table public.push_tokens (
  -- 길이 200자 상한: 가짜 토큰 대량 등록으로 저장소·Expo 발송 한도를 쓰지 못하게 한다.
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[^\]]+\]$' and char_length(token) <= 200),
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default public.app_now()
);
alter table public.push_tokens enable row level security;
create index push_tokens_user_idx on public.push_tokens (user_id);

-- insert는 register_push_token RPC로만(소유자 이전). 앱은 본인 행 select·delete(로그아웃)만 한다.
-- update는 platform만 열어 둔다(token·user_id를 바꿔 남의 토큰을 가로채지 못하게).
revoke all on public.push_tokens from anon;
revoke insert, update on public.push_tokens from authenticated;
grant update (platform) on public.push_tokens to authenticated;

create policy push_tokens_select on public.push_tokens
for select to authenticated
using (user_id = (select auth.uid()));

create policy push_tokens_update on public.push_tokens
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy push_tokens_delete on public.push_tokens
for delete to authenticated
using (user_id = (select auth.uid()));

-- 토큰 등록. 같은 토큰을 다른 사용자가 갖고 있으면 소유자를 본인으로 옮긴다(한 기기 = 한 사용자).
-- p_previous_token: 이 기기의 이전 토큰. 본인 것일 때만 지운다(남의 행은 건드리지 않음).
-- 한 사용자 토큰은 10개까지. 넘으면 updated_at(같으면 token)이 가장 오래된 것부터 지운다
-- (가짜 토큰 대량 등록으로 Expo 발송 한도를 소진하지 못하게).
create or replace function public.register_push_token(p_token text, p_platform text, p_previous_token text default null)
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
  if p_token is null
     or p_token !~ '^Expo(nent)?PushToken\[[^\]]+\]$'
     or char_length(p_token) > 200
     or p_platform is null
     or p_platform not in ('ios', 'android') then
    raise exception using errcode = 'P0001', message = 'invalid_push_token';
  end if;

  insert into public.push_tokens (token, user_id, platform, updated_at)
  values (p_token, v_uid, p_platform, public.app_now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = excluded.updated_at;

  if p_previous_token is not null and p_previous_token <> p_token then
    delete from public.push_tokens where token = p_previous_token and user_id = v_uid;
  end if;

  delete from public.push_tokens t
  where t.user_id = v_uid
    and t.token in (
      select x.token from public.push_tokens x
      where x.user_id = v_uid
      order by x.updated_at desc, x.token desc
      offset 10
    );
end
$$;
revoke execute on function public.register_push_token(text, text, text) from public, anon;
grant execute on function public.register_push_token(text, text, text) to authenticated;
