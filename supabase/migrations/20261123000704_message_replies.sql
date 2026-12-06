-- 채팅 답장 대상 칸(03-chat, M7 Task 9). CHAT-R19
-- 답장은 글 메시지(type = 'text')이고, 대상은 같은 방의 메시지 하나 또는 기록 하나다.
-- 원래 내용은 복사하지 않는다(앱이 볼 때 그 사용자 권한으로 읽는다). 원래 것이 지워지면 대상 칸만 null이 되고
-- reply_kind는 남아 "답장이었음"을 알린다.

-- ─── 칼럼과 check ─────────────────────────────────────────────────────

alter table public.messages
  add column reply_to_message_id uuid null references public.messages (id) on delete set null,
  add column reply_to_record_id uuid null references public.records (id) on delete set null,
  add column reply_kind text null constraint messages_reply_kind_check check (reply_kind in ('message', 'record'));

-- 대상은 하나만. 답장은 글 메시지만.
alter table public.messages
  add constraint messages_reply_single_target check (reply_to_message_id is null or reply_to_record_id is null),
  add constraint messages_reply_text_only check (
    (reply_kind is null and reply_to_message_id is null and reply_to_record_id is null) or type = 'text'
  );

-- 원래 것을 지울 때(on delete set null) 답장 행을 찾는 인덱스. 답장인 행만 담는다.
create index messages_reply_to_message_idx on public.messages (reply_to_message_id)
  where reply_to_message_id is not null;
create index messages_reply_to_record_idx on public.messages (reply_to_record_id)
  where reply_to_record_id is not null;

-- 앱은 답장 칸 셋을 넣을 수 있다(컬럼 권한 20261123000102·0416에 더함). update 권한은 여전히 없다.
grant insert (reply_to_message_id, reply_to_record_id, reply_kind) on public.messages to authenticated;

-- ─── 넣을 때: 칸 짝과 같은 방 확인 ─────────────────────────────────────

-- reply_kind와 대상 칸이 맞는지, 대상이 같은 group_id의 것인지 본다. 기록은 records → challenges.group_id.
-- 존재 여부만 판단하고 대상 내용은 돌려주지 않는다. 오류 문구는 대상이 다른 방에 있는지 없는지를 가르지 않는다.
create or replace function public.messages_reply_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reply_kind is null then
    if new.reply_to_message_id is not null or new.reply_to_record_id is not null then
      raise exception using errcode = 'P0001', message = 'invalid_reply_target';
    end if;
    return new;
  end if;

  -- 글 메시지가 아닌 답장은 check(messages_reply_text_only)가 거부한다.
  if new.type <> 'text' then
    return new;
  end if;

  -- 이 트리거는 RLS with check보다 먼저 돈다. 멤버가 아니면 대상을 보기 전에 같은 오류로 끊어
  -- 그룹 밖 사람이 오류 차이로 대상이 남았는지 알아내지 못하게 한다.
  if not public.is_group_member(new.group_id) then
    raise exception using errcode = 'P0001', message = 'invalid_reply_target';
  end if;

  if new.reply_kind = 'message' then
    if new.reply_to_message_id is null or new.reply_to_record_id is not null
       or not exists (
         select 1 from public.messages m
          where m.id = new.reply_to_message_id and m.group_id = new.group_id
       ) then
      raise exception using errcode = 'P0001', message = 'invalid_reply_target';
    end if;
  elsif new.reply_kind = 'record' then
    if new.reply_to_record_id is null or new.reply_to_message_id is not null
       or not exists (
         select 1 from public.records r
           join public.challenges c on c.id = r.challenge_id
          where r.id = new.reply_to_record_id and c.group_id = new.group_id
       ) then
      raise exception using errcode = 'P0001', message = 'invalid_reply_target';
    end if;
  end if;
  return new;
end
$$;
revoke execute on function public.messages_reply_before_insert() from public, anon, authenticated;

create trigger messages_reply_before_insert
before insert on public.messages
for each row execute function public.messages_reply_before_insert();

-- ─── 저장 뒤: 답장 칸은 바뀌지 않는다 ───────────────────────────────────

-- reply_kind는 그대로, 대상 칸은 null로만 바뀔 수 있다(원래 것을 지울 때 on delete set null).
-- 탈퇴 익명화처럼 다른 칸을 고치는 것은 막지 않는다.
create or replace function public.messages_reply_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reply_kind is distinct from old.reply_kind
     or (new.reply_to_message_id is distinct from old.reply_to_message_id and new.reply_to_message_id is not null)
     or (new.reply_to_record_id is distinct from old.reply_to_record_id and new.reply_to_record_id is not null) then
    raise exception using errcode = 'P0001', message = 'reply_immutable';
  end if;
  return new;
end
$$;
revoke execute on function public.messages_reply_before_update() from public, anon, authenticated;

create trigger messages_reply_before_update
before update of reply_kind, reply_to_message_id, reply_to_record_id on public.messages
for each row execute function public.messages_reply_before_update();

-- ─── chat_messages view: 새 칼럼을 담도록 다시 만든다 ──────────────────

-- m.*는 view를 만든 때의 칼럼으로 고정되므로 20261123000415 정의를 그대로 다시 만든다.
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
