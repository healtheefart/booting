# 기능 스펙

기능마다 폴더 하나에 파일 3개를 둔다. 코드를 쓰기 전에 세 파일이 있어야 한다.

| 파일 | 내용 |
|---|---|
| `requirements.md` | 목적, 사용자 스토리, **수락 기준**(EARS 형식, ID `<PREFIX>-R<n>`), 범위 밖, 미정 |
| `design.md` | 화면(Expo Router 경로), 데이터(테이블, RLS, RPC, 트리거), 흐름, 엣지 케이스, 테스트 방법 |
| `tasks.md` | 체크박스 작업 목록. 작업마다 수락 기준 ID와 주차를 적는다 |

EARS 형식: `WHEN <조건> THE <시스템> SHALL <동작>`. 상시 규칙은 `THE <시스템> SHALL <동작>`이라고 쓴다.

**연결 규칙**: 수락 기준 ID(예: `REC-R5`)는 `tasks.md`, 테스트 이름, 커밋 메시지, `harness/feature_list.json`의 `spec`에서 같은 값으로 쓴다. ID는 바꾸지 않는다. 기준을 없애면 "폐기"로 표시하고 번호는 다시 쓰지 않는다.

**미정**: 스펙에 없는 결정이 필요하면 지어내지 않는다. 해당 `requirements.md`의 "미정"에 질문을 적고 사용자에게 묻는다. 답을 받으면 수락 기준에 반영하고 체크한다.

| 폴더 | 접두사 | 주차 | 미룰 순서 |
|---|---|---|---|
| [01-auth](01-auth/requirements.md) | AUTH | 1 | |
| [02-groups](02-groups/requirements.md) | GRP | 1 | |
| [03-chat](03-chat/requirements.md) | CHAT | 2, 4 | 사진 전송은 2순위로 미룸 |
| [04-challenges](04-challenges/requirements.md) | CHL | 3, 4 | |
| [05-records](05-records/requirements.md) | REC | 3, 4 | |
| [06-reel](06-reel/requirements.md) | REEL | 5 | |
| [07-care](07-care/requirements.md) | CARE | 6 | |
| [08-social](08-social/requirements.md) | SOC | 7 | |
| [09-ranking](09-ranking/requirements.md) | RANK | 7 | 1순위로 미룸 |
| [10-my-records](10-my-records/requirements.md) | MY | 7 | |
