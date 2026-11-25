-- 챙겨주기: 다시 알리기·미확인·받을 수 있는지 안내(07-care, ADR-0017, ADR-0021). CARE-R3, R5, R13
-- (일회성 전환 중: 다시 알리기·미확인은 Task 3에서 채운다)

-- ─── send-push 깨우기 미루기 ──────────────────────────────────────────
-- M2의 문 트리거(push_outbox_after_insert_kick)는 INSERT 문마다 send-push를 깨운다. 발송·미확인 처리는 행마다
-- INSERT하므로 그대로 두면 한 번의 care_tick이 수백 번 HTTP를 부를 수 있다.
-- app.push_kick_defer가 'on'이면 깨우지 않고, care_tick이 끝에 한 번만 깨운다.
-- 이미 적용된 M2 마이그레이션은 고치지 않고 여기서 다시 정의한다. 나머지 동작은 M2와 같다.
create or replace function public.push_outbox_after_insert_kick()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.push_kick_defer', true), '') = 'on' then
    return null;
  end if;
  if exists (select 1 from inserted_rows) then
    perform public.kick_send_push();
  end if;
  return null;
end
$$;
revoke execute on function public.push_outbox_after_insert_kick() from public, anon, authenticated;
