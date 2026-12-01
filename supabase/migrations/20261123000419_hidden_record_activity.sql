-- 숨긴 기록의 활동 소식도 숨긴다(08-social SOC-R5, R14, #198).
-- 20261123000414의 messages_select는 메시지 자체를 신고했을 때만 숨겨서, 신고로 숨긴 기록을 알리던 활동 소식
-- (system, system_kind 'activity', ref_type 'record')이 채팅에 남고 누르면 빈 하루 영상이 열렸다.
-- 활동 소식은 가리키는 기록의 숨김(신고한 사람 숨김·그룹 전체 자동 숨김)을 따른다. 기록 주인은 자기 기록처럼 계속 본다.
-- view chat_messages(security_invoker)와 Realtime도 messages RLS를 따르므로 함께 빠진다.
-- 이미 적용된 마이그레이션은 고치지 않고 여기서 정책을 다시 만든다.

drop policy messages_select on public.messages;
create policy messages_select on public.messages
for select to authenticated
using (
  public.is_group_member(group_id)
  and (sender_id = (select auth.uid()) or not public.is_hidden_for_me('message', id))
  and not (
    type = 'system' and system_kind = 'activity' and ref_type = 'record'
    and public.is_hidden_for_me('record', ref_id)
    -- 기록 주인은 records RLS로 자기 기록을 보므로 이 조회는 주인에게만 1행을 돌려준다
    and not exists (
      select 1 from public.records r
      where r.id = ref_id and r.user_id = (select auth.uid())
    )
  )
);
