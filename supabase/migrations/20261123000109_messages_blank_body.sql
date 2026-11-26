-- 빈 메시지 거부를 앱 검증과 맞춘다(03-chat CHAT-R1 "DB 제약과 앱 검증 양쪽").
-- M1 check(messages_text_body)의 SQL trim은 스페이스만 지워서 줄바꿈·탭·전각 공백만 있는 본문이 통과했다.
-- 앱(zod trim)과 같게 공백 문자를 모두 지운 뒤 1자 이상인지 본다. 1000자 상한은 그대로 원문 기준이다.
alter table public.messages drop constraint messages_text_body;
alter table public.messages add constraint messages_text_body check (
  type <> 'text'
  or (
    body is not null
    and char_length(btrim(body, E' \t\n\r\v\f 　﻿')) >= 1
    and char_length(body) <= 1000
  )
);
