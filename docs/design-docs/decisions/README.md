# 결정 기록(ADR)

중요한 기술·제품 결정을 하나에 파일 하나로 남긴다. 에이전트가 의도된 설계를 "고치지" 않도록 이유를 적는다.

- 파일 이름: `ADR-NNNN-<짧은-이름>.md` (번호는 0001부터)
- 형식: 상태(제안/확정/대체됨) · 날짜 · 맥락 · 결정 · 이유 · 대안 · 결과
- 결정을 바꾸면 기존 ADR을 지우지 않고 상태를 "대체됨(ADR-NNNN)"으로 바꾼 뒤 새 ADR을 쓴다.

| 번호 | 제목 | 상태 |
|---|---|---|
| [0001](ADR-0001-expo-react-native.md) | 앱 프레임워크로 Expo(React Native) 사용 | 확정 |
| [0002](ADR-0002-supabase-backend.md) | 백엔드로 Supabase 사용 | 확정 |
| [0003](ADR-0003-on-device-clip-merge.md) | 하루 영상은 기기 안 자체 네이티브 모듈로 합치기 | 확정 |
| [0004](ADR-0004-day-boundary-4am-kst.md) | 하루 경계는 KST 새벽 4시 | 확정 |
| [0005](ADR-0005-no-money-features.md) | 벌금·결제·보상 기능을 넣지 않음 | 확정 |
| [0006](ADR-0006-harness-docs.md) | 하네스 엔지니어링 문서 구조 | 대체됨(ADR-0010) |
| [0007](ADR-0007-data-retention.md) | 데이터 보존과 삭제(나감, 탈퇴, 영상 1년) | 확정 |
| [0008](ADR-0008-push-policy.md) | 푸시 정책(채팅만 끄기, 챙겨주기 그만 받기). 묶음은 0018, 챙겨주기 수락은 0022로 바뀜 | 확정 |
| [0009](ADR-0009-offline-upload-queue.md) | 오프라인 기록과 업로드 대기열 | 확정 |
| [0010](ADR-0010-superpowers-workflow.md) | 하네스 장치를 걷어내고 superpowers 흐름으로 전환 | 확정 |
| [0011](ADR-0011-challenge-tab-and-shallow-depth.md) | 챌린지 탭을 첫 화면으로, 화면 깊이는 얕게 | 확정 |
| [0012](ADR-0012-plan-cascade.md) | 단계 계획 연쇄 갱신(plan-cascade 스킬과 훅). 코드 쓰기 차단은 0020에서 없앰 | 대체됨(ADR-0020) |
| [0013](ADR-0013-block-and-report-filtering.md) | 차단은 차단한 사람의 조회(RLS·RPC)에서만 거르고 순위·제3자 집계는 그대로, 채팅은 행 유지(`chat_messages.is_blocked_sender`), 푸시는 받는 사람을 정하는 SQL에서 거름 | 확정 |
| [0014](ADR-0014-challenge-icon-and-title-limits.md) | 챌린지 아이콘은 Emoji 11.0 이하, 기본 제목은 20자 | 확정 |
| [0015](ADR-0015-invite-rpc-only.md) | 초대 코드는 create_invite RPC로만 만든다 | 확정 |
| [0016](ADR-0016-app-identifier.md) | 앱 식별자(번들 id·패키지 이름)는 app.booting | 확정 |
| [0017](ADR-0017-push-outbox-queue.md) | 모든 푸시(챙겨주기 포함)는 DB push_outbox 대기열을 거치고 send-push는 보내기만 | 확정 |
| [0018](ADR-0018-chat-push-immediate.md) | 채팅·활동 소식 푸시는 바로 보내고 그룹별 묶음 표시는 알림 센터에 맡김 | 확정 |
| [0020](ADR-0020-autonomous-harness.md) | 자율 진행 하네스(Orca 지휘, 자동 머지와 거부 목록, 이슈 한 목록, plan-cascade 차단 제거) | 제안(하네스 PR 머지로 확정) |
| [0021](ADR-0021-own-clips-storage-select.md) | 나간 그룹의 내 영상은 Storage 본인 읽기 정책(owner = auth.uid())으로 서명, Edge Function 없음 | 확정 |
| [0022](ADR-0022-care-one-time.md) | 챙겨주기는 일정 없는 일회성 알림, 수락 절차 없이 보호자별 그만 받기 | 확정 |
| [0023](ADR-0023-defer-device-gates.md) | 기기·Mac 확인은 출시 전으로(`출시 전` 라벨 게이트는 Task 시작·의존을 막지 않음), account Step 게이트는 코드 Step 먼저 | 제안(하네스 PR 머지로 확정) |
| [0024](ADR-0024-push-tap-routes.md) | 찌르기 알림 [기록하기]·[확인하기] 버튼, 활동 소식 알림은 그 하루 영상으로, 안 읽은 수·기간 밖 찌르기 | 확정 |
| [0025](ADR-0025-offline-record-context.md) | 오프라인 촬영 문맥은 챌린지 탭에서 미리 받고 기기에 사용자별로 24시간 저장, 로그아웃 때 삭제 | 확정 |
| [0026](ADR-0026-forget-push-token.md) | 오프라인 로그아웃 때 못 지운 푸시 토큰은 기기 지울 목록에 남기고, 다음에 앱을 열 때 로그인 없는 `forget_push_token`(토큰·소유자 일치 행만)으로 지움 | 확정 |
| [0027](ADR-0027-account-deletion-revoke.md) | 계정 삭제는 Edge Function `delete-account`가 토큰 사용자만, Apple 토큰은 삭제 때 재로그인 code로 철회·카카오는 Admin 키로 연결 끊기(실패해도 삭제 계속) | 확정 |
| [0028](ADR-0028-report-retention.md) | 신고 기록은 그룹이 지워져도 남기고(group_id만 비움) 대상 작성자(`target_author_id`)를 함께 두며 1년 뒤 `purge_old_reports`(pg_cron)로 지움 | 확정 |
| [0029](ADR-0029-push-retry-limit.md) | 푸시 티켓 일시 오류는 그 기기만 다시 보내고(`push_outbox.target_tokens`), 시도 10번(약 10분)이면 포기해 기존 정리 규칙으로 지움 | 확정 |
| [0030](ADR-0030-task-unit-workers-context-budget.md) | 작업자 하나 = Task 하나, `**Files:**`가 겹치지 않으면 같은 단계 병렬, 문맥 40%(40만 토큰) 훅으로 교대(끝낸 것까지 PR). 0020 결정 1을 바꿈 | 제안(하네스 PR 머지로 확정) |
| [0031](ADR-0031-design-system.md) | 디자인 시스템: `StyleSheet` 유지, 토큰은 `src/lib/theme/`(색 역할·글씨 단계·간격), `components/ui.tsx` export 유지, 다크 모드는 역할만, 아이콘은 Ionicons 한 세트, 시스템 글꼴 | 확정, 일부 대체됨(0041) |
| [0032](ADR-0032-record-memo.md) | 기록 미리보기와 입력을 한 화면으로(P-4·P-2), 새로 찍기 전 묻기(P-5), 지난 입력값은 고르기·예/아니요만 기기에(P-3), 영상 위 메모는 영상에 새기지 않고 `records.memo`(40자)에, 금액 빠른 입력 | 제안(사람 승인 PR 머지로 확정) |
| [0033](ADR-0033-notes-challenge-alarms.md) | 챙겨주기·찌르기를 없애고 쪽지(글 → 3초 영상 답장), 챌린지 알림(요일·시각 3개, 다시 알림), 1대1 방(두 사람 그룹), 알림 종류별 설정으로 대신함. 그룹 10개 상한 없앰. 0008·0022·0024 일부를 바꿈 | 제안(사람 승인 PR 머지로 확정) |
| [0034](ADR-0034-activity-mute.md) | 활동 소식 알림은 채팅 알림과 따로 끈다: 방마다 "활동 소식 알림" + 내 설정 "활동 소식 알림", 둘 다 켜져야 보냄, 서버 SQL에서 거름 | 제안(사람 승인 PR 머지로 확정) |
| [0035](ADR-0035-reply-instead-of-comments.md) | 댓글을 없애고 채팅 답장하기(같은 방의 메시지·기록, 내용 복사 없음, DB가 같은 방 확인)로 대신함 | 제안(사람 승인 PR 머지로 확정) |
| [0036](ADR-0036-landscape-3s-caption-burn.md) | 기록은 가로 1280×720 3초 고정(한 번 누르기), 글자판(시각·메모·입력값)은 앱과 같은 부품을 투명 PNG로 찍어 합칠 때 `clip-merger`가 덮음. 0032의 "새기지 않음"·0003의 720×1280을 바꿈 | 제안(사람 승인 PR 머지로 확정) |
| [0037](ADR-0037-copy-tone.md) | 말투 규칙 9가지와 문구 표 C-001~C-606을 #206 표대로 확정(다시 하기 두 문장, 뒤로 아이콘+"뒤로 가기", 삭제·취소 통일, 날짜·형식 이름 통일). 서버 문구는 그대로 | 승인 |
| [0038](ADR-0038-note-block-like-chat.md) | 받는 사람이 보낸 사람을 차단해도 쪽지는 채팅 차단처럼 만들고(접어 보임, 푸시·답장 없음, 보내기 제한에 셈), 보낸 사람이 차단했거나 1대1 방을 만들 수 없으면 만들지 않음. NOTE-R12를 바꿈 | 제안(사람 승인 PR 머지로 확정) |
| [0039](ADR-0039-direct-room-name.md) | 1대1 방에 각자 나만 보는 방 이름(1~20자, 본인만 읽고 씀): 내 목록·채팅 머리·나에게 오는 방 이름 제목 푸시에 쓰고, 없으면 상대(보낸 사람) 닉네임. 방 구조는 그대로 | 제안(사람 승인 PR 머지로 확정) |
| [0040](ADR-0040-challenge-participation-limit.md) | 끝나지 않은 챌린지 참여는 모든 방 합쳐 한 사람당 5개까지(참여 행 insert 트리거, 사람 단위 잠금), 방을 나가거나 내보내지면 그 방의 끝나지 않은 참여도 끝냄, 지난 종료일로 만들기·끝난 챌린지 기간 늘리기 막음 | 제안(사람 승인 PR 머지로 확정) |
| [0041](ADR-0041-design-system-v2.md) | 디자인 시스템 v2: 로고 색(남색 잉크·파랑·틴트, 코랄은 셔터만), Wanted Sans 세 굵기 런타임 불러오기, 글씨 단계·모서리(card 28·panel 32)·화면 옆 24, 움직임 토큰. 0031을 일부 대체 | 제안(사람 승인 PR 머지로 확정) |
| [0042](ADR-0042-large-text-compact-chat.md) | 최종 글씨 배율 1.5 이상이면 알림 꺼짐 안내를 아이콘·"알림 꺼짐"·[설정 열기] 한 줄로, 채팅 입력 안내를 "메시지"로 보임. 화면 읽기는 전체 문구. CHAT-R10에 큰 글씨 예외 | 제안(사람 승인 PR 머지로 확정) |
