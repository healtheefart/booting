-- 오프라인 로그아웃 뒤 이 기기 푸시 토큰 다시 지우기(AUTH-R9, #103, ADR-0026).
-- 로그아웃 때 push_tokens 삭제가 실패하면 앱이 (사용자, 토큰)을 기기에 남기고, 다음에 앱을 열 때 이 함수로 지운다.
-- 그때는 세션이 없으므로 anon도 부를 수 있다. 토큰 값(기기와 send-push만 앎)과 그 소유자 id가 모두 맞는 행만 지운다.
-- 다른 계정이 같은 기기에서 다시 등록해 소유자가 옮겨졌으면 지우지 않는다. 지웠는지 여부는 돌려주지 않는다(존재 확인에 못 쓰게).
create or replace function public.forget_push_token(p_token text, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 로그인 없이 부르는 함수라 auth.uid()를 확인하지 않는다. 판단 기준은 토큰 값과 소유자 id다.
  if p_token is null or p_user_id is null then
    return;
  end if;
  delete from public.push_tokens where token = p_token and user_id = p_user_id;
end
$$;
revoke execute on function public.forget_push_token(text, uuid) from public;
grant execute on function public.forget_push_token(text, uuid) to anon, authenticated;
