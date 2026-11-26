-- 109의 빈 본문 check에서 세로 탭·폼 피드를 `\v`·`\f` 대신 16진 이스케이프로 쓴다(CHAT-R1).
-- `\v`는 Postgres 문서의 E-문자열 이스케이프 목록에 없어, 버전에 따라 글자 'v'로 읽히면 "v" 같은 본문이 거부될 수 있다.
alter table public.messages drop constraint messages_text_body;
alter table public.messages add constraint messages_text_body check (
  type <> 'text'
  or (
    body is not null
    and char_length(btrim(body, E' \t\n\r\x0B\x0C 　﻿')) >= 1
    and char_length(body) <= 1000
  )
);
