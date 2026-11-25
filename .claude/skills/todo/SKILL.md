---
name: todo
description: 계획·PR·이슈·Orca 상태 상황판을 그대로 보여 준다(사용자 전용, 요약·처리 없음)
disable-model-invocation: true
---

# /todo

1. `node scripts/harness/status-board.mjs`를 실행한다.
2. 출력을 코드 블록 그대로 보여 준다.
3. 요약하지 않는다. 추가 조회(gh, orca, 파일 읽기)를 하지 않는다. 항목을 처리하지 않는다.

메인 세션이 아니어도 쓸 수 있다. 처리는 사용자가 `/main-session`이나 다른 요청으로 따로 시킨다.
