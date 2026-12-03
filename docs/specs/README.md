# 기능 스펙

기능마다 폴더 하나에 파일 2개를 둔다. 작업 분해는 superpowers `writing-plans`가 `docs/superpowers/plans/`에 만든다.

| 파일 | 내용 |
|---|---|
| `requirements.md` | 목적, 사용자 스토리, **수락 기준**(EARS 형식, ID `<PREFIX>-R<n>`), 범위 밖, 미정 |
| `design.md` | 화면(Expo Router 경로), 데이터(테이블, RLS, RPC, 트리거), 흐름, 엣지 케이스, 테스트 방법 |

EARS 형식: `WHEN <조건> THE <시스템> SHALL <동작>`. 상시 규칙은 `THE <시스템> SHALL <동작>`이라고 쓴다.

**연결 규칙**: 수락 기준 ID(예: `REC-R5`)는 구현 계획, 테스트 이름, 커밋 메시지에서 같은 값으로 쓴다. ID는 바꾸지 않는다. 기준을 없애면 "폐기"로 표시하고 번호는 다시 쓰지 않는다.

**미정**: 스펙에 없는 결정이 필요하면 지어내지 않는다. 해당 `requirements.md`의 "미정"에 질문을 적고 사용자에게 묻는다. 답을 받으면 수락 기준에 반영하고 체크한다.

단계(M1~M5)는 [재시작 설계](../superpowers/specs/2026-11-23-booting-design.md) 8장을 따른다. 한 스펙이 여러 단계에 나뉘면 어느 기준이 어디로 가는지는 설계 문서 8.1에 있다.

| 폴더 | 접두사 | 단계 | 미룰 순서 |
|---|---|---|---|
| [01-auth](01-auth/requirements.md) | AUTH | M1(푸시 토큰은 M2) | |
| [02-groups](02-groups/requirements.md) | GRP | M1(그룹 관리·카카오 공유는 M5) | |
| [03-chat](03-chat/requirements.md) | CHAT | M2, M5(사진) | 사진 전송은 2순위로 미룸 |
| [04-challenges](04-challenges/requirements.md) | CHL | M1(수정·삭제는 M5) | |
| [05-records](05-records/requirements.md) | REC | M1(만료 예고 M2, 삭제·보관 정리 M5) | |
| [06-reel](06-reel/requirements.md) | REEL | M1(이어보기), M4(합치기) | |
| [07-care](07-care/requirements.md) | CARE | M3 | 2026-12-03 없앰(ADR-0033) |
| [08-social](08-social/requirements.md) | SOC | M2(찌르기), M4(리액션·댓글), M5(나머지) | 찌르기 없앰, 알림 종류별 설정 추가(2026-12-03, ADR-0033) |
| [09-ranking](09-ranking/requirements.md) | RANK | M5 | 1순위로 미룸 |
| [10-my-records](10-my-records/requirements.md) | MY | M4 | |
| [11-challenge-tab](11-challenge-tab/requirements.md) | CTAB | M1 | |
| [12-notes](12-notes/requirements.md) | NOTE | 쪽지·챌린지 알림 계획(`docs/superpowers/plans/2026-12-03-care-options.md`) | 2026-12-03 새로 씀 |
