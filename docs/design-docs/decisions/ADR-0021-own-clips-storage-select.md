# ADR-0021: 나간 그룹의 내 영상은 Storage 본인 읽기 정책으로 서명한다

- 상태: 확정 · 날짜: 2026-11-25 · 결정 이슈: #16

## 맥락
그룹을 나가도 내 기록은 남고(02-groups), 내 기록 탭은 나간 그룹의 기록도 목록·캘린더·합치기에 보여 준다(MY-R1, MY-R5). 합치려면 클립의 서명 URL이 필요한데, M1의 Storage `records` 버킷 select 정책은 경로 첫 폴더(`group_id`)의 현재 멤버만 읽게 한다. 그래서 나간 그룹의 내 클립은 서명을 받지 못해 내려받기가 실패한다.

처음 설계(10-my-records `design.md`)는 Edge Function `sign-my-clips`가 본인 확인 뒤 서명 URL을 발급하는 방식이었다.

## 결정
- Storage `records` 버킷 select에 `owner = auth.uid()` 조건을 OR로 더한다(정책 `records_objects_select_own`, 마이그레이션 `20261123000303_records_owner_select.sql`). 본인이 올린 객체는 그룹을 나간 뒤에도 읽는다.
- 남이 올린 객체는 그대로 같은 그룹 현재 멤버만 읽는다. insert·update 정책은 바꾸지 않는다.
- Edge Function `sign-my-clips`는 만들지 않는다.
- 수락 기준(`requirements.md`)과 core-beliefs는 바뀌지 않는다.

## 이유
- 읽기 범위가 "본인이 올린 파일"로만 넓어져 그룹 밖으로 남의 데이터가 새지 않는다(core-beliefs 6).
- 서버 함수가 하나 줄어 비용과 관리할 코드가 줄어든다(core-beliefs 8의 서버 비용 0 지향).
- 정책이라 PGlite `test:db`로 검증할 수 있다(`MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가`).

## 감수한 것
- Storage `owner` 열이 업로드한 사람과 같다는 데 기대다. M1 insert 정책이 `owner = auth.uid()`를 강제하고, update 정책이 owner 변경을 막으므로 다른 사람 이름으로 올린 객체는 생기지 않는다.
- 탈퇴로 계정이 지워지면 그 사람 객체도 지우므로(SECURITY 탈퇴 처리) 이 정책으로 남는 접근은 없다.

## 대안
- Edge Function `sign-my-clips`: 본인 확인과 서명을 서버 코드로 한다. 함수 배포·비용이 늘고 PGlite로 검증할 수 없다.
- 나간 그룹 클립은 합치기에서 뺀다: MY-R5(나간 그룹 기록도 합치기)를 지키지 못한다.
