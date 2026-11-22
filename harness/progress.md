# 진행 기록

세션이 끝날 때마다 **맨 위에** 기록을 추가한다. 다음 세션의 에이전트가 이것만 읽고 이어서 일할 수 있어야 한다.

```
## YYYY-MM-DD · <에이전트(Claude/Codex)> · <작업한 feature_list id>
- 한 일:
- 통과로 바꾼 항목:
- 다음 할 일:
- 막힌 것 / 사용자에게 물을 것:
```

---

## 2026-11-23 · Claude · (계획 단계) 개발 도구 변경
- 한 일: superpowers 플러그인을 프로젝트 범위로 설치했다(`.claude/settings.json`의 `enabledPlugins`). Claude Code 훅 설정(pre-commit 검사, TDD 가드)을 `settings.json`에서 지웠다. 스크립트 파일은 `.claude/hooks/`에 남아 있지만 연결되어 있지 않다. CLAUDE.md, AGENTS.md, docs/QUALITY.md, code-reviewer 에이전트를 이 설정에 맞게 고쳤다.
- 통과로 바꾼 항목: 없음
- 다음 할 일: 커밋 전 품질 게이트(`docs/QUALITY.md`)는 직접 실행한다. 1주차 시작 지시를 기다린다.
- 막힌 것: 품질 게이트와 TDD가 더 이상 기계로 강제되지 않는다(core-beliefs 14와 어긋남). 사용자 결정으로 ADR은 남기지 않았다.

## 2026-11-10 · Claude · (계획 단계) 미정 인터뷰 반영
- 한 일: 스펙의 미정 질문을 사용자와 인터뷰해서 01~09 스펙에 반영했다. 새 스펙 10-my-records를 만들고 ADR-0007~0009를 썼다. feature_list는 111개(모두 미통과)다.
- 통과로 바꾼 항목: 없음
- 추가 인터뷰: 내보낸 멤버 재입장 차단(GRP-R20), 안내 메시지 푸시 없음(CHAT-R15), 영상 만료 예고(REC-R17), 내 기록 기본 보기는 캘린더(MY-R8)로 정했다. feature_list는 115개다.
- 다음 할 일: 남은 미정 2개를 1주차 전에 정한다. ① 초대 도메인 이름(02-groups) ② 챌린지 아이콘 세트 구성(04-challenges, 10-my-records, 디자인 에셋과 함께). 그다음 1주차 시작 지시를 기다린다.
- 막힌 것: 없음

## 2026-11-10 · Claude · (계획 단계)
- 한 일: 하네스 엔지니어링 문서 세트 작성(CLAUDE.md, AGENTS.md, ARCHITECTURE.md, docs/, harness/). 앞서 코드리뷰 스킬 `booting-review`, `code-reviewer` 에이전트, Claude Code pre-commit 훅 뼈대를 만들었다.
- 통과로 바꾼 항목: 없음
- 다음 할 일: 사용자가 스펙의 "미정" 질문에 답한다. 1주차 시작 지시를 기다린다.
- 막힌 것: 앱 코드는 사용자 지시 전까지 쓰지 않는다. pre-commit 훅이 실제로 실행되는지는 `/hooks`를 열거나 재시작한 뒤 확인해야 한다.
