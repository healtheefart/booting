# M7: 가로 3초 기록·글자 새김·멤버별 하루 목록·답장 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**단계:** M7
**상태:** 진행 전
**Depends on:** M6
**앞 계획 반영:** #221(2026-12-04), #226(2026-12-04), #227(2026-12-04), #228(2026-12-04), #229(2026-12-04), #230(2026-12-04), #232(2026-12-04), #236(2026-12-04), #240(2026-12-04), #242(2026-12-04), #243(2026-12-04), #244(2026-12-04), #251(2026-12-04), #259(2026-12-05), #260(2026-12-05), #263(2026-12-05), #264(2026-12-05), #265(2026-12-05), #266(2026-12-05), #268(2026-12-05), #270(2026-12-05), #272(2026-12-05), #273(2026-12-05), #274(2026-12-05), #275(2026-12-05)

**Goal:** 버튼 한 번에 가로 3초를 찍고, 저장·공유 영상에 글자판(시각·메모·입력값)을 새기며, 챌린지·그룹 화면에서 멤버별 하루 영상을 내려 보고, 댓글 대신 채팅 답장을 쓰게 한다.

**Architecture:** 촬영은 `capture-logic.ts`의 컨트롤러를 "한 번 누르면 3초"로 바꾸고 촬영 화면만 가로로 고정한다. 글자판은 순수 함수(`captionParts`) + 화면 부품(`ClipCaption`) 하나를 미리보기·하루 영상·목록·새김이 함께 쓰고, 합칠 때 그 부품을 화면 밖에서 1280×720 투명 PNG로 찍어 `clip-merger`가 클립마다 덮는다(ADR-0036). 멤버별 목록은 새 조회 함수 하나(기존 `records_select` RLS를 그대로 따름)와 재생 판정 순수 함수 위에 만든다. 댓글은 마이그레이션으로 지우고, 답장은 `messages`의 답장 대상 칸 + 같은 방 확인 트리거로 DB가 판정한다(ADR-0035, 원칙 6·7).

**Tech Stack:** Expo(React Native, TypeScript), `react-native-vision-camera`(기존), `expo-screen-orientation`(새), `react-native-view-shot`(새), `expo-video`(기존), 자체 네이티브 모듈 `modules/clip-merger`(iOS AVFoundation, Android Media3 Transformer), Supabase(Postgres, RLS), `test:db`(PGlite + jest), jest-expo.

**Spec:** `docs/superpowers/specs/2026-12-03-setlog-recording-design.md`(승인 2026-12-03). 함께 읽을 것: `docs/specs/05-records/requirements.md`(REC-R2·R3·R4·R12·R18·R21), `docs/specs/06-reel/requirements.md`(REEL-R4·R5·R13·R14~R16), `docs/specs/10-my-records/requirements.md`(MY-R5), `docs/specs/03-chat/requirements.md`(CHAT-R19), `docs/specs/08-social/requirements.md`(SOC-R2 없앰), ADR-0036·0035, `MOBILE-DESIGN.md`, `docs/QUALITY.md` 3장.

## Global Constraints
- 기록 영상: 가로 1280×720, 약 2Mbps, 오디오 포함, **3초 고정**. 녹화 중 멈춤 없음. 3초 전에 끊기면 버리고 "다시 찍어 주세요".
- 촬영 화면만 가로. 다른 화면은 `app.config.ts`의 `orientation: 'portrait'` 그대로. 세로로 들어도 촬영을 막지 않는다.
- 글자판 배치: 가운데 큰 촬영 시각(KST 24시간제 `HH:mm`), 그 아래 메모(있을 때만), 맨 아래 입력값 한 줄(있을 때만, 지금 `formatOverlay`의 값 형식, 예: `₩4,500 · 커피`). 개인 제목·사람 이름은 넣지 않는다.
- 새김은 저장·공유로 기기에서 합칠 때만 한다. 서버 원본 클립에는 글자가 없다. 서버 영상 처리 없음(원칙 8).
- 합친 mp4는 1280×720. 세로 옛 클립은 비율을 지켜 맞추고 남는 곳은 검게.
- 멤버별 목록: 화면에 다 보이는 칸만 소리 없이 동시 자동 재생, **최대 3칸**. 소리는 소리 아이콘을 누른 칸 하나만. 칸을 누르면 재생. 크게 보기 아이콘 → 하루 영상 화면(지금 클립부터). "동작 줄이기"면 자동 재생 없음. 그룹 목록은 저장·공유 없음.
- 댓글 없음. 리액션은 기록·하루 영상·메시지 그대로(SOC-R1).
- 답장: 글 메시지만, 대상은 같은 방의 메시지 하나 또는 기록 하나, 미리보기 내용은 복사하지 않음. 원래 것이 없으면 "지워진 메시지예요"/"지워진 기록이에요", 볼 수 없으면 "볼 수 없는 메시지예요"/"볼 수 없는 기록이에요".
- 새 문구는 `strings.ts`에만 둔다. 셋로그의 이름·그림·문구·화면 모양은 쓰지 않는다(원칙 5). 색·간격은 `src/lib/theme` 토큰, 아이콘은 `components/icon.tsx`(ADR-0031).
- 모든 새 버튼·아이콘은 접근성 레이블과 44pt 이상 터치 영역(QUALITY 3장).
- 채팅 답장(이 계획, 메뉴 [답장], 글)과 쪽지 영상 답장(M8, 쪽지의 [답장하기])은 다른 기능이다. 용어집은 "답장(채팅)"·"답장(쪽지)"로 나눈다. 화면 문구가 헷갈리지 않게 두 버튼 이름을 다르게 둔다.
- 신고 대상 종류는 그때 main에 있는 값에서 `comment`만 뺀다(M8이 먼저 머지돼 종류를 더했으면 그대로 둔다).
- 화면 파일(`app`·`components`·`src/features`의 `.tsx`)의 hex 색 리터럴과 `cancel`·`destructive` 버튼이 없는 `Alert.alert`는 lint 오류다(#242). 새 색은 `src/lib/theme/colors.ts`에 역할로 더하고(글자가 놓이면 `textPairs` 대비 테스트), 영상 위 글자·어둠막은 `cameraColors`(`onCamera`·`scrim`)를 먼저 쓴다. 안내는 `useNotice().show`.
- 마이그레이션 대역은 `202611230007xx`(M8은 `0008xx`). 새 함수는 `security`·`search_path ''`·`revoke`/`grant`를 기존 함수와 같게.

## Review Focus
1. **세로로 든 채 찍기와 왼쪽·오른쪽 회전**: 사람은 어느 방향으로 돌려도 똑바른 영상을 기대한다 → Task 2에 `REC-R21: 왼쪽·오른쪽 가로 모두 저장 방향 메타데이터가 가로(회전 0 또는 180 보정)` 테스트.
2. **녹화 중 앱이 백그라운드로 가거나 전화가 옴**: 3초 안 된 클립이 대기열에 들어가면 안 된다 → Task 1 `REC-R2: 3초 전에 cancel되면 결과 없이 파일을 지우고 retry 안내`.
3. **메모·입력값이 아주 긴 경우(40자 메모 + 항목 5개)**: 글자판이 1280×720 밖으로 넘치거나 겹치면 안 된다 → Task 3 `REEL-R4: 40자 메모와 긴 입력값 줄은 줄바꿈·말줄임으로 글자판 영역 안에 들어감`.
4. **목록에서 빠르게 스크롤하거나 소리 켠 칸이 화면 밖으로 나감**: 소리가 남아 있거나 4칸 이상 재생되면 안 된다 → Task 7 `REEL-R16: 소리 켠 칸이 화면 밖으로 나가면 소리 칸이 없어지고 다른 칸은 소리 없음`.
5. **다른 그룹의 기록·메시지를 답장 대상으로 넣기(직접 API 호출)**: 내용이 새면 안 된다 → Task 9 `CHAT-R19: 다른 그룹 기록·메시지를 답장 대상으로 INSERT하면 거부`.

---

## 사람이 먼저 준비할 것
- 없음. 기기·Mac 확인은 Task 11, 호스팅 DB 반영은 Task 12(게이트)에서 한다.

## 앞 단계에서 받는 것
- M6: 디자인 토큰·공용 컴포넌트(`AppButton`, `Icon`, `useReduceMotion`, `useNotice`), 리디자인된 촬영·미리보기(`record-review.tsx`, `review-flow.ts`, `memo-editor.tsx`), 하루 영상 메모(`records.memo`, `day_reel`·`my_day_clips`가 memo 반환), 리액션 칩(`ReactionChip`).
- M6은 아직 `완료`가 아니다: 게이트 M6-T14(iOS·실기기 화면 확인, #210)가 남았다. 코드는 M6-T13(#251)까지 main에 있다. `src/lib/database.types.ts`의 `memo`는 CLI 없이 손으로 더한 것이다(M6 알게 된 것 2026-12-04).
- `clip-merger`는 아직 실기기 빌드 전이고 `package.json`의 `expo.autolinking.exclude`에 있다(M4 게이트). Task 4가 켠다.

## 파일 구조
- `src/features/records/capture-logic.ts` — 3초 한 번 누르기 컨트롤러(Task 1)
- `src/features/records/camera.tsx`, `src/features/records/camera-orientation.ts`(새) — 가로 촬영 화면·회전 판정(Task 2)
- `src/features/reel/caption.ts`(새, `overlay.ts`를 대체) — 글자판 순수 모델(Task 3)
- `components/clip-caption.tsx`(새) — 글자판 화면 부품(Task 3)
- `modules/clip-merger/**` — 그림 덮기·1280×720(Task 4)
- `src/features/reel/merge/caption-snapshot.tsx`(새), `runner.ts`, `native-deps.ts`, `types.ts` — 새김 연결(Task 5)
- `supabase/migrations/20261123000701_record_duration_3s.sql`(Task 1), `..._702_member_day_clips.sql`(Task 6), `..._703_drop_comments.sql`(Task 8), `..._704_message_replies.sql`(Task 9)
- `src/features/reel/member-day/`(새 폴더: `queries.ts`, `playback.ts`, `MemberDayList.tsx`, `strings.ts`) — 멤버별 목록(Task 7)
- `src/features/chat/reply.ts`, `ReplyQuote.tsx`(새) — 답장(Task 10)

---

### Task 1: 3초 고정 녹화(REC-R2·R3)

**Depends on:** 없음

**Files:**
- Modify: `src/features/records/capture-logic.ts`, `src/features/records/camera.tsx`, `src/features/records/strings.ts`, `src/features/records/build-job.test.ts`(REC-R13 상한 5500 → 3500, 기준 변경), `supabase/tests/records.test.ts`(`REC-R3: duration_ms는 2000~5500만` → 2500~3500, 기준 변경), `docs/generated/*`
- Create: `supabase/migrations/20261123000701_record_duration_3s.sql`, `supabase/tests/record-duration.test.ts`
- Test: `src/features/records/capture-logic.test.ts`

**Interfaces:**
- Produces: `RECORD_MS = 3000`, `DB_MIN_DURATION_MS = 2500`, `DB_MAX_DURATION_MS = 3500`. `CaptureController = { press(): Promise<void>; cancel(): Promise<void>; isBusy(): boolean }`(`release` 없앰). `CaptureResult = { kind: 'clip'; uri; durationMs } | { kind: 'interrupted' } | { kind: 'error' }`(`too-short` 없앰). `remainingSeconds(elapsedMs)`는 3 → 0.

- [x] **Step 1: 실패하는 테스트**(`capture-logic.test.ts`의 2초·5초 테스트를 아래로 **바꾼다** — 기준이 바뀐 것이지 약하게 만드는 것이 아님): `REC-R2: press 한 번이면 녹화를 시작하고 3000ms 뒤 저절로 stopRecording`, `REC-R2: 녹화 중 press를 다시 눌러도 무시`, `REC-R2: 3초 전에 cancel되면 결과는 interrupted이고 파일을 지움`, `REC-R2: 녹화기 오류면 error`, `REC-R2: durationMs는 2500~3500으로 맞춤`(3500 넘는 값만 자르고 안쪽 값은 그대로), ★(보안 검토) `REC-R2: 녹화기가 2500ms 전에 스스로 끝나면 clip이 아니라 interrupted이고 파일을 지움` → FAIL 확인. `clampDurationMs`는 상한(3500)만 자르고, 잰 길이가 2500 미만이면 올려 맞추지 않고 파일을 지운 뒤 `interrupted`로 처리한다.
- [x] **Step 2:** 컨트롤러 구현, 카메라 화면은 누르고 있기(`onPressIn/Out`) 대신 `onPress` 한 번. 버튼 둘레 3초 진행 표시(`useReduceMotion`이면 숫자만), 스크린 리더 `AccessibilityInfo.announceForAccessibility`로 "찍는 중"·"다 찍었어요", `interrupted`면 "다시 찍어 주세요"(`strings.ts`). 앱이 백그라운드로 가면 기존처럼 `cancel()`. → PASS
- [x] **Step 3: DB(원칙 7):** 실패하는 `supabase/tests/record-duration.test.ts` — `REC-R2: duration_ms 2400·3600 INSERT 거부, 3000 허용`. 마이그레이션 701: 기존 check(`2000~5500`)를 지우고 `check (duration_ms between 2500 and 3500) not valid`(옛 개발 데이터는 검사하지 않음). `docs/generated` 갱신. → `npm run test:db -- record-duration` PASS
- [x] **Step 4:** REC-R3: 녹화 해상도 1280×720 가로·약 2Mbps 설정. 지금 `camera.tsx`가 vision-camera 5의 `useVideoOutput({ targetResolution: CommonResolutions.HD_16_9, targetBitRate: 2_000_000, enableAudio: true, fileType: 'mp4' })`로 이미 주고 있으니(포맷·`videoBitRate` API 아님) 이 옵션을 순수 함수로 꺼낸다. 테스트 `REC-R3: 녹화 옵션은 1280x720, 비트레이트 약 2Mbps`.
- [x] **Step 5:** `npx jest src/features/records` 전부 통과 → 커밋 `feat(records): 한 번 누르면 3초 고정 녹화(REC-R2·R3)`

### Task 2: 가로 촬영 화면(REC-R21)

**Depends on:** M7-T1

**Files:**
- Create: `src/features/records/camera-orientation.ts`, `src/features/records/camera-orientation.test.ts`, `src/features/records/camera-controls.tsx`·`camera-controls.test.tsx`(2026-12-05 M7-T2: 카메라 위 배치를 그리기 전용 부품으로 나눠 렌더 테스트)
- Modify: `src/features/records/camera.tsx`, `app/(modals)/record/[challengeId].tsx`, `src/features/records/strings.ts`, `package.json`(`expo-screen-orientation`), `app.config.ts`·`src/lib/app-config.test.ts`(`expo-screen-orientation` 설정 플러그인을 넣을 때)
- Test: `src/features/records/camera-orientation.test.ts`, `src/features/records/record-review.test.tsx`

**Interfaces:**
- (2026-12-05 M7-T2 구현: `videoRotationFor` 대신 vision-camera `orientationSource='interface'`(`CAMERA_ORIENTATION_SOURCE`)와 양쪽 가로 잠금 `CAMERA_LOCKS`를 씀. 결정 기록 참고)
- Produces: `cameraLiveClock(now: Date): string`(KST `HH:mm`), `videoRotationFor(deviceOrientation: 'landscape-left' | 'landscape-right' | 'portrait' | 'portrait-upside-down'): 0 | 90 | 180 | 270`. 촬영 화면 props에 `topText?: string`(M8 쪽지 답장이 넘김, 비면 숨김).

- [x] **Step 1: 실패하는 테스트:** `REC-R21: 지금 시각은 KST 24시간제 HH:mm`(예: UTC `2026-12-02T23:12Z` → `08:12`), `REC-R21: 왼쪽·오른쪽 가로 모두 저장 영상이 똑바른 가로가 되는 회전값`, `REC-R21: 세로여도 촬영 버튼은 켜져 있고 막는 문구 없음`, `REC-R21: topText가 있으면 위쪽에 보이고 없으면 없음`, `REC-R21: 촬영·전환·플래시·닫기 버튼 접근성 레이블과 44 이상` → FAIL
- [x] **Step 2:** 촬영 화면에 들어오면 `ScreenOrientation.lockAsync(LANDSCAPE)`, 녹화가 끝나 미리보기로 가거나 닫으면 `PORTRAIT_UP`으로 되돌린다(언마운트에서도). 가운데 큰 시각(1분마다 갱신, 폴링 아님: 다음 분 경계에 타이머 하나), 촬영 버튼은 가로 화면 오른쪽 가운데, 전환·플래시는 그 옆. 셋로그 모양은 따라 하지 않고 토큰으로. → PASS
- [x] **Step 3:** 미리보기(REC-R4)는 세로 화면 위쪽에 16:9 영상. `record-review.test.tsx`에 `REC-R4: 미리보기 영상 칸은 가로 16:9` 추가 → PASS
- [x] **Step 4:** Android 에뮬레이터(`booting_api36`)에서 가로로 돌려 찍고 미리보기가 세로로 돌아오는지 확인, 캡처를 PR에 붙인다. 실기기 회전 확인은 Task 11. (2026-12-06: 화면 코드는 PR #271로 머지됨. 이 worktree에 `.env`가 없고 기록 화면까지 로그인이 필요해 에뮬레이터 회전·세로 복귀 확인과 캡처는 M7-T11 Step 1로 넘김, 실기기 회전은 Step 3·#256)
- [x] **Step 5:** 커밋 `feat(records): 가로 촬영 화면과 촬영 중 시각(REC-R21)`

### Task 3: 글자판 모델과 화면 부품(REEL-R4, REC-R4·R18)

**Depends on:** 없음

**Files:**
- Create: `src/features/reel/caption.ts`, `src/features/reel/caption.test.ts`, `components/clip-caption.tsx`, `components/clip-caption.test.tsx`
- Modify: `src/features/reel/overlay.ts`(지우고 `caption.ts`로 옮김, 부르는 곳 고침), `src/features/reel/ReelPlayer.tsx`, `src/features/records/record-review.tsx`
- Modify: `src/features/records/record-preview.tsx`(미리보기 메모 겹침이 실제로 있는 곳), `src/features/reel/index.ts`·`index.test.ts`(공개 이름 `formatOverlay`), `src/features/reel/strings.ts`(`overlayLabel`), `src/features/my-records/view.ts`·`view.test.ts`(`formatOverlay` 세 곳)
- Delete: `src/features/reel/overlay.ts`, `src/features/reel/overlay.test.ts`(값 형식 테스트는 `caption.test.ts`로 옮김)
- Test: `src/features/reel/caption.test.ts`, `components/clip-caption.test.tsx`, `src/features/reel/ReelPlayer.test.tsx`

**Interfaces:**
- Produces: `type CaptionParts = { time: string; memo: string | null; valuesLine: string | null; topText: string | null }`. `captionParts(clip: { captured_at: string; values: Record<string, unknown>; memo?: string | null }, fields: ChallengeField[], topText?: string | null): CaptionParts`(값 형식은 지금 `formatOverlay`와 같고 `' · '`로 잇는다). `ClipCaption`(props `{ parts: CaptionParts; width: number; height: number }`) — 비율로 배치해 화면 크기(미리보기)와 1280×720(새김)에서 같은 모양.

- [x] **Step 1: 실패하는 테스트:** `REEL-R4: time은 KST HH:mm, memo는 trim 뒤 비면 null, valuesLine은 sort_order 순 ' · '로 잇고 값이 없으면 null`, `REEL-R4: 개인 제목·사람 이름은 받지도 넣지도 않음`(★보안 검토: `custom_title`·`display_name`이 더 붙은 clip 객체를 넘겨도 `CaptionParts` 값과 `ClipCaption` 요소 트리 글자에 그 값이 없음을 단언), `REEL-R4: 40자 메모와 긴 입력값 줄은 줄바꿈·말줄임으로 글자판 안에 들어감`(`numberOfLines`·`adjustsFontSizeToFit` 단언), `REEL-R4: 시각은 가운데, 메모는 그 아래, 입력값은 맨 아래` → FAIL
- [x] **Step 2:** 구현. 글자는 밝은 영상에서도 읽히게 그림자 또는 반투명 바탕(토큰에 `captionShadow`를 더하면 `MOBILE-DESIGN.md`에 적는다). → PASS
- [x] **Step 3:** 미리보기(`record-review.tsx`)와 하루 영상(`ReelPlayer.tsx`)의 기존 겹침(메모 위쪽, 입력값 아래쪽)을 `ClipCaption`으로 바꾼다. 실패 테스트 먼저: `REC-R4: 메모·입력값을 고치면 미리보기 글자판이 바로 바뀜`, `REEL-R4: 재생 중 클립의 글자판을 보여 줌`(기존 `REEL-R4: 메모 위쪽` 테스트는 새 배치로 바꾼다). → `npx jest src/features/reel src/features/records components` PASS
- [x] **Step 4:** 커밋 `feat(reel): 시각·메모·입력값 글자판 하나로(REEL-R4)`
- [x] **Step 5:** (plan-cascade, Step 4 커밋 전에 함께) `formatOverlay`를 지우면 `src/features/my-records/view.ts`(목록 줄 `HH:mm · 값`)와 `src/features/reel/index.ts` 공개 이름이 깨진다. 내 기록 목록 줄 형식은 바꾸지 않고(`view.test.ts` 기대값 그대로) `captionParts` 위에서 만들도록 옮기고, `index.test.ts` 공개 이름 목록을 고친다. 미리보기 메모 겹침은 `record-preview.tsx`에서 `ClipCaption`으로 바꾼다. 글자판 색은 `cameraColors`·`textPairs`를 쓴다(hex는 lint 오류).

### Task 4: `clip-merger` 그림 덮기·가로 출력(REEL-R5) [HUMAN-GATE: mac]

**Depends on:** 없음

**Files:**
- Modify: `modules/clip-merger/src/ClipMerger.types.ts`, `modules/clip-merger/index.ts`, `modules/clip-merger/index.test.ts`, `modules/clip-merger/ios/ClipMergerModule.swift`, `modules/clip-merger/android/src/main/java/app/booting/**`, `modules/clip-merger/README.md`, `package.json`(`expo.autolinking.exclude`에서 `clip-merger` 빼기)

**Interfaces:**
- Produces: `type MergeClipInput = { uri: string; overlayUri?: string }`. `merge(clips: MergeClipInput[], opts: { width: 1280; height: 720; outputDir: string; outputName: string }): Promise<MergeResult>`. 클립 하나만 넣어도 된다(M8 쪽지 답장). 거부 코드는 그대로(`E_MERGE_FAILED`, `E_NO_SPACE`, `E_CANCELED`).

- [ ] **Step 1: 실패하는 테스트**(`index.test.ts`, 네이티브 모듈 목): `REEL-R5: merge는 clips 배열과 1280x720을 네이티브에 그대로 넘김`, `REEL-R5: 네이티브 모듈이 없으면 E_MERGE_FAILED` → FAIL → TS 타입·래퍼 → PASS
- [ ] **Step 2: Android:** Media3 `Transformer` `Composition`에서 클립마다 `EditedMediaItem`에 `OverlayEffect(listOf(BitmapOverlay.createStaticBitmapOverlay(...)))`(그 클립 시간 동안), 출력 1280×720 `LAYOUT_SCALE_TO_FIT`(세로 옛 클립은 검은 여백). `overlayUri`가 없으면 덮지 않는다. 에뮬레이터에서 3클립(1개 세로) 합치기 결과를 열어 글자판·여백·소리를 확인하고 캡처를 PR에 붙인다.
- [ ] **Step 3: iOS:** `AVMutableVideoComposition` 1280×720 + `AVVideoCompositionCoreAnimationTool`(클립마다 그림 층을 그 시간 범위에만 보이게), 기존 `fitTransform` 유지. Windows에서는 빌드할 수 없으니 코드만 쓰고 [HUMAN-GATE: mac] 단계(Task 11)에서 확인한다.
- [ ] **Step 4:** autolinking에서 빼 둔 것을 되돌리고(README "다시 켜는 방법"), Android 개발 빌드가 되는지 확인. 빌드 환경 문제(#218)면 결정 요청.
- [ ] **Step 5:** 커밋 `feat(clip-merger): 클립마다 그림 덮기와 1280x720 가로 출력(REEL-R5)`

### Task 5: 합칠 때 글자판 새기기(REEL-R5·R13, MY-R5)

**Depends on:** M7-T3, M7-T4

**Files:**
- Create: `src/features/reel/merge/caption-snapshot.tsx`, `src/features/reel/merge/caption-snapshot.test.tsx`
- Modify: `src/features/reel/merge/{runner,native-deps,types,temp}.ts`, `src/features/reel/merge/runner.test.ts`, `src/features/reel/merge/native-deps.test.ts`, `package.json`(`react-native-view-shot`)

**Interfaces:**
- Consumes: Task 3 `captionParts`, `ClipCaption`. Task 4 `merge(clips, { width: 1280, height: 720, ... })`.
- Produces: `MergeClip`에 `memo: string | null; values: Record<string, unknown>; fields: ChallengeField[]` 추가(`listClips`가 `day_reel`·`my_day_clips` 반환에서 채움). `MergeDeps.renderCaption(parts: CaptionParts, destUri: string): Promise<void>`(1280×720 투명 PNG를 `destUri`에 씀).

- [ ] **Step 1: 실패하는 테스트**(`runner.test.ts`): `REEL-R5: 클립마다 글자판 PNG를 만들어 overlayUri로 함께 넘김`, `REEL-R5: 보관 기간이 지난 클립은 글자판도 만들지 않음`, `REEL-R13: 끝나거나 취소·실패하면 PNG도 임시 폴더와 함께 지움`, `MY-R5: 날짜 전체 합치기도 클립마다 그 챌린지 fields로 글자판을 만듦` → FAIL
- [ ] **Step 2:** `caption-snapshot.tsx`: 화면 밖(보이지 않는 위치) `View` 1280×720에 `ClipCaption`을 그리고 `captureRef(..., { format: 'png', result: 'tmpfile', width: 1280, height: 720 })` 뒤 `destUri`로 옮긴다. 한 번에 하나씩 순서대로. 테스트 `REEL-R5: renderCaption은 투명 png 1280x720을 destUri에 씀`(view-shot 목). → PASS
- [ ] **Step 3:** 성능 기록: 에뮬레이터에서 클립 30개 합치기 시간을 재서 "알게 된 것"에 적는다. 20초를 넘으면 목표를 바꾸지 말고 결정 요청(REEL-R13).
- [ ] **Step 4:** `npx jest src/features/reel src/features/my-records` PASS → 커밋 `feat(reel): 합칠 때 글자판 새기기(REEL-R5·R13, MY-R5)`

### Task 6: 멤버별 하루 조회 함수(REEL-R14~R16 데이터)

**Depends on:** 없음

**Files:**
- Create: `supabase/migrations/20261123000702_member_day_clips.sql`, `supabase/tests/member-day-clips.test.ts`
- Modify: `docs/generated/*`, `src/lib/database.types.ts`

**Interfaces:**
- Produces: `public.member_day_clips(p_group_id uuid, p_challenge_id uuid, p_day_key date)` — `p_challenge_id`가 null이면 그룹 범위. 반환 행: `user_id, display_name, left boolean, record_id, challenge_id, challenge_title, challenge_icon, captured_at, video_path, thumb_path, memo, "values", fields jsonb`(기록 없는 참여자·멤버는 `record_id` null인 행 하나). `security invoker`라 `records_select`(같은 그룹 멤버, 차단·신고 숨김 거르기)를 그대로 탄다.

- [x] **Step 1: 실패하는 테스트:** `REEL-R14: 챌린지 범위는 그 챌린지 그날 기록만, captured_at 오름차순`, `REEL-R15: 그룹 범위는 그 그룹 모든 챌린지 그날 기록, 다른 그룹 기록 없음`, `REEL-R14·R15: 기록 없는 참여자·멤버는 record_id null 행`, `REEL-R14·R15: 나간 멤버·참여 취소한 사람도 그날 기록이 있으면 나옴(left=true)`, `REEL-R16: 차단한 사람·신고로 숨긴 기록은 빠짐`(차단한 사람은 `record_id` null 행으로도 나오지 않음), `REEL-R16: 다른 그룹 사용자가 부르면 0행`, `REEL-R16: 그룹을 나간 사람이 부르면 0행`(그룹 범위·챌린지 범위 둘 다, 보안 검토 ★), `REEL-R16: custom_title을 돌려주지 않음`, `REEL-R16: anon 실행 거부` → FAIL
- [x] **Step 2:** 마이그레이션(`security invoker`, `search_path ''`, `revoke all from public, anon; grant execute to authenticated`) → `npm run test:db -- member-day-clips` PASS. `security definer`로 바꾸지 않고, 다른 사람 행은 `challenge_participants_public`·`public_profiles`로 읽는다. 챌린지는 `challenges.group_id = p_group_id`로 묶는다(보안 검토 ★)
- [x] **Step 3:** 커밋 `feat(reel): 멤버별 하루 조회 함수(REEL-R14~R16)`

### Task 7: 멤버별 하루 목록 화면(REEL-R14~R16)

**Depends on:** M7-T3, M7-T6

**Files:**
- Create: `src/features/reel/member-day/{queries,playback,strings}.ts`, `src/features/reel/member-day/MemberDayList.tsx`, 각 `*.test.ts(x)`
- Modify: `app/challenge/[id]/index.tsx`, `app/group/[id]/index.tsx`, `app/challenge/[id]/reel/[userId]/[day].tsx`(쿼리 `start=<recordId>`), `src/features/reel/ReelPlayer.tsx`(시작 클립)

**Interfaces:**
- Consumes: Task 6 `member_day_clips(p_group_id, p_challenge_id, p_day_key)`(반환 칸 `user_id, display_name, left, record_id, challenge_id, challenge_title, challenge_icon, captured_at, video_path, thumb_path, memo, values, fields`, 타입 `src/lib/database.types.ts`), Task 3 `ClipCaption`(`@/components/clip-caption`)·`captionParts`·`fitRect`(`@/src/features/reel`), 리액션은 `ReactionBar({ target: { type: 'record', recordId }, me })`(`@/src/features/social` index. `ReactionChip`은 index에서 내보내지 않고, `social/index.ts`는 Task 8이 고친다), 날짜 경계는 `currentDayKey`·`dayKeyOf`·`addDays`(`@/src/lib/day-key`, 그룹 `created_at`은 timestamptz라 `dayKeyOf`로 바꿈, 챌린지는 `start_date`), Task 10의 `openReplyToRecord(recordId)`(없으면 Task 10이 이 버튼을 연결; 이 Task는 [답장] 자리만 둔다).
- Produces: `groupMemberDays(rows): MemberDay[]`(`MemberDay = { userId; name; left; clips: MemberClip[] }`, `name`은 `display_name`. 순서는 `member_day_clips`가 이미 REEL-R16대로 정렬해 주므로 행 순서를 그대로 지키며 `user_id`로 묶고, `record_id` null 행은 `clips: []`, `video_path` null 클립은 건너뛸 차례로 표시). `playbackPlan(input: { visibleIds: string[]; fullyVisibleIds: string[]; scrolling: boolean; reduceMotion: boolean; tapped: string[]; soundId: string | null }): { playing: string[]; soundId: string | null }`.

- [x] **Step 1: 실패하는 테스트**(`playback.test.ts`, `queries.test.ts`): `REEL-R16: 다 보이는 칸만 최대 3칸 재생`, `REEL-R16: 스크롤 중에는 재생 없음`, `REEL-R16: 동작 줄이기면 누른 칸만 재생`, `REEL-R16: 소리는 고른 칸 하나만, 다른 칸 소리를 켜면 앞 칸은 꺼짐`, `REEL-R16: 소리 켠 칸이 화면 밖으로 나가면 soundId null`, `REEL-R16: 기록 있는 사람이 최근 순으로 위, 없는 사람은 아래`, `REEL-R16: 보관 기간이 지난 클립은 건너뛰고 차례만 표시`, `REEL-R16: 날짜는 오늘보다 뒤로 못 가고 시작일(챌린지)·만든 날(그룹)보다 앞으로 못 감`, `REEL-R16: 서명 실패·재생 실패 때 서명 URL·video_path·입력값을 로그에 남기지 않음`(보안 검토 ★) → FAIL → 구현 → PASS
- [x] **Step 2:** `MemberDayList`(`FlatList` + `onViewableItemsChanged`, 칸마다 `expo-video` 재생기를 재생 중인 칸에만 만들고 화면 밖이면 내려놓음, 보이는 칸만 서명 URL 요청). 칸: 이름(나간 사람은 "(나감)"), 16:9 영상 + `ClipCaption`, 소리 아이콘·크게 보기 아이콘(레이블 "소리 켜기"/"소리 끄기", "크게 보기", 44pt), 그룹 목록은 클립의 챌린지 아이콘·기본 제목, 칸 아래 지금 클립의 리액션 칩·[답장]. 빈 사람 "아직 기록 없음", 빈 날 "이날은 기록이 없어요", 날짜 ‹ › (`strings.ts`). 요소 트리 테스트: `REEL-R16: 아이콘 접근성 레이블과 44 이상`, `REEL-R15: 그룹 목록에 저장·공유 버튼 없음`, `REEL-R16: 크게 보기를 누르면 그 사람 하루 영상을 지금 클립부터 엶`, `REEL-R16: 서명 URL은 화면에 보이는 칸의 클립만 요청`, `REEL-R15: 그룹 목록 칸 제목은 기본 제목만, 개인 제목 없음`(보안 검토 ★). 화면 오류는 `strings.ts` 문장만 쓰고 `e.message`를 보이지 않는다.
- [x] **Step 3:** 챌린지 상세에 챌린지 목록, 그룹 화면에 그룹 목록을 넣는다. 그룹 화면에서 목록과 채팅·기존 내용을 어떻게 나눌지는 디자인 시스템 안에서 정하고 에뮬레이터 캡처로 PR에 보인다(새 탭 깊이를 늘리지 않음, 원칙 16). (2026-12-05: 화면 연결 코드는 PR #272로 머지됨 — `app/challenge/[id]/index.tsx:176`, `app/group/[id]/index.tsx:213`. #257이 열려 있어 에뮬레이터 캡처는 M7-T11 Step 1로 넘김)
- [x] **Step 4:** 에뮬레이터에서 멤버 3명 이상 목록 스크롤·소리·크게 보기 확인, 캡처. → 커밋 `feat(reel): 챌린지·그룹 멤버별 하루 목록(REEL-R14~R16)` (2026-12-05: 커밋은 PR #272에서 함. #257이 열려 있어 에뮬레이터 확인·캡처는 M7-T11 Step 1로 넘김)

### Task 8: 댓글 없애기(SOC-R2 없앰)

**Depends on:** 없음

**Files:**
- Create: `supabase/migrations/20261123000703_drop_comments.sql`, `supabase/tests/drop-comments.test.ts`
- Delete: `src/features/social/{comments,CommentSheet}.*`, 댓글 전용 테스트
- Modify: `src/features/social/{hooks,index,parsers,queries,queryKeys,strings,view,flow,errors,message-batch,SocialSection,MessageSocialRow,MessageReactionSheet}.ts(x)`, `src/features/social/report/{hide-in-cache,report-schema}.ts`, `src/features/chat/{MessageList.tsx,social-actions.ts}`, `scripts/record-delete-safety.test.ts`(`CommentSheet.tsx`·`useDeleteComment` 항목만 빼고 기록 삭제 확인 검사는 그대로), `scripts/keyboard-avoiding.test.ts`(Step 6), `supabase/functions/_shared/operator-notice{,.test}.ts`(Step 7), `supabase/tests/{reactions-comments→reactions,reports,blocks,account-deletion}.test.ts`(Step 7, 댓글이 빠져 `reactions.test.ts`로 이름 바꿈), `supabase/tests/helpers/db.ts`(마이그레이션 앞에서 멈추는 `stopBefore`), `docs/specs/08-social/design.md`, `src/lib/database.types.ts`, `docs/generated/*`

**Interfaces:**
- Produces: 신고 대상 종류 `record | message | user`. 리액션 API는 그대로.

- [x] **Step 1: 실패하는 테스트**(`drop-comments.test.ts`): `SOC-R2: comments 테이블이 없음`, `SOC-R5: target_type 'comment' 신고는 거부`, `SOC-R5: 댓글 대상 옛 신고·hidden_contents 행이 지워짐`, `SOC-R1: 리액션(record·day_reel·message)은 그대로 됨` → FAIL
- [x] **Step 2:** 마이그레이션: 댓글 대상 `reports`·`hidden_contents`·내 숨김 행 지우기 → check를 `('record', 'message', 'user')`/`('record', 'message')`로 → `report_content`·계정 삭제(`delete_account_data`)·하루 영상 정리(`purge_empty_day_reel`, REC-R12) 함수의 댓글 분기 지우기(최신 정의를 복사해 고침, `is_hidden_for_me`·`delete_record`는 댓글 분기가 없어 그대로) → ★ `drop function add_comment`·`delete_comment` → `drop table public.comments`. → `npm run test:db` 전부 PASS(댓글 전용 pgTAP는 지우고, 리액션 테스트는 남긴다)
- [x] **Step 3:** 앱 코드에서 댓글 화면·쿼리·문구를 지운다. `grep -rn "comment" src app supabase/functions`가 0건(리액션 등 다른 뜻 제외)인지 확인. `docs/specs/08-social/design.md`의 댓글 줄·테스트 표 정리.
- [x] **Step 4:** `npm run verify` 통과 → 커밋 `refactor(social): 댓글 없애기(SOC-R2, ADR-0035)`
- [x] **Step 5:** (plan-cascade, Step 3에서 함께) `scripts/record-delete-safety.test.ts`(Modify)는 `CommentSheet.tsx`·`useDeleteComment`도 검사한다. 댓글 항목만 빼고 기록 삭제 확인 검사는 그대로 남긴다(테스트 이름의 "댓글"만 뺌, 검사 약화 아님).
- [x] **Step 6:** (plan-cascade #263, Step 3에서 함께) `scripts/keyboard-avoiding.test.ts`의 검사 대상 목록에 `src/features/social/CommentSheet.tsx`가 있다. 파일을 지우면 그 줄만 빼고(테스트 이름의 "댓글"도 뺌) 나머지 입력 화면 검사는 그대로 둔다.
- [x] **Step 7:** (plan-cascade #270, Step 2·3에서 함께) 댓글 익명화 줄은 Edge Function이 아니라 SQL `delete_account_data`(`20261123000415_account_deletion.sql:164,176`)에 있어 703에서 고친다. Edge Function 쪽 댓글 참조는 운영자 알림 이름표 `supabase/functions/_shared/operator-notice.ts:10`(`comment: '댓글'`)뿐이라 그 항목을 뺀다. 기존 DB 테스트 `reactions-comments`·`reports`·`blocks`·`account-deletion`의 댓글 단언은 테이블이 없어지므로 함께 정리하고, 리액션·기록·메시지·사용자 단언은 그대로 둔다(검사 약화 아님). 메시지 메뉴 `MessageReactionSheet.tsx`의 댓글 버튼(`onOpenComments`, `actionComments`)도 지운다.

### Task 9: 답장 DB(CHAT-R19)

**Depends on:** M7-T8

**Files:**
- Create: `supabase/migrations/20261123000704_message_replies.sql`, `supabase/tests/message-replies.test.ts`
- Modify: `src/lib/database.types.ts`, `docs/generated/*`

**Interfaces:**
- Produces: `messages.reply_to_message_id uuid null references messages(id) on delete set null`, `messages.reply_to_record_id uuid null references records(id) on delete set null`, `messages.reply_kind text null check (reply_kind in ('message','record'))`(지워져도 "답장이었음"이 남음). 둘 다 채우면 거부, `reply_kind`와 칸이 맞아야 함(INSERT 때), 답장은 `type = 'text'`만.

- [x] **Step 1: 실패하는 테스트:** `CHAT-R19: 같은 방 메시지·기록에 답장 INSERT 허용`, `CHAT-R19: 다른 그룹 메시지·기록을 대상으로 하면 거부`, `CHAT-R19: image·system 메시지는 답장이 될 수 없음`, `CHAT-R19: 대상 두 개를 함께 넣으면 거부`, `CHAT-R19: 원래 메시지·기록을 지우면 칸은 null이고 reply_kind는 남음`, `CHAT-R19: 답장 칸은 저장 뒤 바꿀 수 없음`, `CHAT-R19: 다른 그룹 사용자는 답장 행을 못 읽음(기존 RLS)`, `CHAT-R19: 그룹 밖 사용자가 답장을 넣으면 대상이 있든 없든 같은 거부`(보안 검토 ★) → FAIL
- [x] **Step 2:** 마이그레이션(칼럼, check, `before insert` 트리거로 같은 `group_id` 확인 — 기록은 `records → challenges.group_id`, 트리거 함수 `security definer`·`search_path ''`, 존재 여부만 판단하고 내용은 돌려주지 않음. 보안 검토 ★: 트리거 맨 앞에서 `is_group_member(new.group_id)`를 먼저 보고 아니면 같은 `invalid_reply_target`, 컬럼 권한은 답장 칸 셋만 `grant insert`(표 전체·update grant 없음), `chat_messages` view는 `security_invoker = true`·revoke/grant를 그대로 두고 다시 만듦). → `npm run test:db -- message-replies` PASS
- [x] **Step 3:** 커밋 `feat(chat): 답장 대상 칸과 같은 방 확인(CHAT-R19)`
- [x] **Step 4:** (plan-cascade #273, Step 1·2에서 함께) `messages`를 고치는 길은 계정 삭제 `delete_account_data`의 `update public.messages set sender_id = null, author_deleted = true`(`20261123000703_drop_comments.sql:188`)뿐이다. "답장 칸은 저장 뒤 바꿀 수 없음" 막기는 `reply_*` 칸이 바뀔 때만 거부하고 다른 칸 갱신은 통과시킨다. 테스트 `CHAT-R19: 작성자가 탈퇴해도(delete_account_data) 답장 행과 답장 칸은 그대로 남음`을 Step 1에 더한다. 원래 메시지·기록이 지워질 때의 `on delete set null`도 같은 막기에 걸리지 않게 한다(FK가 칸을 null로 바꾸는 갱신은 허용, `reply_kind`는 그대로).

### Task 10: 답장 화면(CHAT-R19)

**Depends on:** M7-T9, M7-T7

**Files:**
- Create: `src/features/chat/reply.ts`, `src/features/chat/reply.test.ts`, `src/features/chat/ReplyQuote.tsx`, `src/features/chat/ReplyQuote.test.tsx`
- Modify: `src/features/chat/{Composer.tsx,MessageBubble.tsx,MessageList.tsx,use-send-message.ts,message-pages.ts,strings.ts,queries.ts,message-cache.ts,sender.ts,social-actions.ts,ChatRoom.tsx,blocked.ts}`, `src/features/social/ContentActionsSheet.tsx`(메뉴에 [답장]), `app/group/[id]/index.tsx`(답장 대상 쿼리 받기), `src/features/reel/member-day/MemberDayList.tsx`, `app/challenge/[id]/reel/[userId]/[day].tsx`([답장] 버튼)

**Interfaces:**
- Consumes: Task 9 칼럼. Task 7 [답장] 자리.
- Produces: `type ReplyTarget = { kind: 'message'; id: string } | { kind: 'record'; id: string }`. `quoteView(target, lookup): { state: 'ok'; ... } | { state: 'deleted' } | { state: 'hidden' }`. `openReplyToRecord(router, groupId, recordId)` → `/group/<groupId>?replyRecord=<recordId>`.

- [x] **Step 1: 실패하는 테스트:** `CHAT-R19: 메뉴에서 답장을 고르면 입력창 위에 원래 메시지가 붙고 ×로 뗌`, `CHAT-R19: 기록에 답장하면 그 기록 그룹 채팅이 열리고 기록이 붙음`, `CHAT-R19: 보내면 reply_kind와 대상 id가 실림, 다시 보내기에도 그대로`, `CHAT-R19: 메시지 미리보기는 이름과 한 줄(사진은 "사진"), 기록은 썸네일·이름·기본 제목·시각`, `CHAT-R19: 지워졌으면 "지워진 메시지예요"/"지워진 기록이에요", 볼 수 없으면 "볼 수 없는 …"이고 눌러도 이동 없음`, `CHAT-R19: 붙은 메시지를 누르면 그 위치까지 불러와 스크롤·강조`, `CHAT-R19: 붙은 기록을 누르면 하루 영상을 그 클립부터 엶`, `CHAT-R19: [답장] 메뉴는 스크린 리더 동작으로도 고를 수 있음`, `CHAT-R19: 차단한 사람의 메시지를 붙인 답장은 "볼 수 없는 메시지예요"이고 이름·내용이 없음`(보안 검토 ★), `CHAT-R19: 차단하면 이미 보이던 붙은 메시지도 바로 "볼 수 없는 메시지예요"`(보안 검토 ★) → FAIL → 구현 → PASS
- [x] **Step 2:** 미리보기 내용은 기존 조회(RLS)로 읽고 복사하지 않는다. 미리보기 메시지는 `chat_messages`(또는 `is_blocked_sender`가 붙은 캐시 행)에서 읽고 `is_blocked_sender`면 `hidden`으로 판정한다. `messages` 표에서 직접 읽지 않는다. 미리보기 캐시는 차단·해제 때 `setChatSenderBlocked`로 함께 고친다(보안 검토 ★). 화면 안 오류는 `strings.ts` 문장만(`e.message` 금지).
- [x] **Step 3:** 에뮬레이터에서 메시지·기록 답장과 이동 확인, 캡처 → `npx jest src/features/chat src/features/social src/features/reel` PASS → 커밋 `feat(chat): 메시지·기록 답장하기(CHAT-R19)` (코드·jest 끝. 에뮬레이터 확인·캡처는 M7-T11 Step 1 "답장 전체 캡처"로 넘김: 호스팅 DB에 704가 없어(#257, M7-T12 Step 1) 답장 보내기가 실패한다)

### Task 11: M7 완료 판정

**Depends on:** M7-T1~T10

- [ ] **Step 1:** Android 에뮬레이터: 촬영(가로 왼쪽·오른쪽·세로로 든 채), 미리보기, 하루 영상 저장·공유 mp4(글자판·세로 옛 클립 여백·소리), 촬영 화면 회전·세로 복귀 캡처(Task 2 Step 4에서 넘어옴: 가로로 돌려 찍고 미리보기·닫은 뒤 이전 화면이 세로로 돌아오는지), 멤버별 목록 두 곳(Task 7 Step 3·4에서 넘어옴: #257 반영 뒤 멤버 3명 이상 목록 스크롤·소리·크게 보기, 그룹 화면 [챌린지] 칸 배치 캡처), 답장 전체 캡처(작업자)
- [ ] **Step 2:** [HUMAN-GATE: mac] iOS 개발 빌드(`clip-merger` 그림 덮기 포함)와 같은 확인
- [ ] **Step 3:** [HUMAN-GATE: device] 실기기 2대(iOS, Android): 가로 회전 저장 방향, 3초 녹화 중 전화·백그라운드, 합친 mp4가 기본 갤러리에서 재생되고 글자판이 앱 모양과 같은지, 목록 동시 재생
- [ ] **Step 4:** `npm run verify` 전체 통과, CI 녹색, `superpowers:verification-before-completion`, `superpowers:requesting-code-review`, 이 계획 상태 `완료`, `plan-cascade`

### Task 12: 호스팅 DB 반영

**Depends on:** M7-T1, M7-T6, M7-T8, M7-T9

- [ ] **Step 1:** [HUMAN-GATE: account] 마이그레이션 701~704를 호스팅 DB에 반영하고 `src/lib/database.types.ts`를 다시 생성한다. 앱을 내보내기 전에 해야 한다(701 전이면 3초 기록은 기존 check 2000~5500에도 맞아 올라가지만, 704 전이면 답장 보내기가 실패한다).

---

## 다음 단계에 넘기는 것
- M8(#225, 쪽지 Task 9): 가로 촬영 화면의 `topText` prop(Task 2), `captionParts(clip, fields, topText)`·`ClipCaption`(Task 3), `merge([{ uri, overlayUri }], { width: 1280, height: 720, ... })`(Task 4), `MergeDeps.renderCaption`(Task 5). 쪽지 답장에 새기는 때(찍을 때 vs 합칠 때)는 M8 계획이 정하고 이 인터페이스를 그대로 쓴다.
- 이름: `RECORD_MS`, `DB_MIN_DURATION_MS`, `DB_MAX_DURATION_MS`, `CaptionParts`, `captionParts`, `ClipCaption`, `MergeClipInput`, `member_day_clips`, `MemberDay`, `playbackPlan`, `ReplyTarget`, `quoteView`, `openReplyToRecord`, `messages.reply_to_message_id`·`reply_to_record_id`·`reply_kind`.
- 03-chat·08-social·용어집은 M8도 고친다. 먼저 머지된 쪽에 맞춰 둘 다 남긴다.

## 보안 검토

| 위험 | 공격 시나리오 | 대응 | 위치 | 검증 테스트 |
|---|---|---|---|---|
| 앱을 거치지 않고 길이를 속여 저장 | 사용자가 API를 직접 불러 `duration_ms`를 1000이나 5000으로 넣는다. 옛 check(2000~5500)는 2400·3600도 받는다 | 기존: 마이그레이션 701에서 check를 `2500~3500 not valid`로 바꿈(원칙 7, 범위는 사람이 2026-12-03 승인) | Task 1 Step 3, `supabase/migrations/20261123000701_record_duration_3s.sql` | `REC-R2: duration_ms 2400·3600 INSERT 거부, 3000 허용` |
| 3초가 안 된 클립이 길이 보정 때문에 DB 검사를 통과 | 전화가 와서 녹화기가 1.2초에 스스로 끝내면 컨트롤러가 `clip`으로 받아 2500으로 올려 맞춰 저장한다 | ★ 맞춤은 상한(3500)에만 쓰고, 2500 미만이면 파일을 지우고 `interrupted` | Task 1 Step 1·2, `src/features/records/capture-logic.ts` | `REC-R2: 녹화기가 2500ms 전에 스스로 끝나면 clip이 아니라 interrupted이고 파일을 지움` |
| 중간에 끊긴 클립이 대기열로 들어감 | 녹화 중 앱이 백그라운드로 가서 덜 찍힌 파일이 올라간다 | 기존: `cancel()`이면 `interrupted`, 파일 삭제, "다시 찍어 주세요" | Task 1 Step 1·2, `capture-logic.ts`, `camera.tsx` | `REC-R2: 3초 전에 cancel되면 결과는 interrupted이고 파일을 지움` |
| 갤러리 영상이 들어오는 길 | 촬영 대신 파일을 고르는 경로가 생긴다 | 기존: Task 1은 녹화 흐름만 바꾸고 파일 고르기를 넣지 않음(원칙 3, ESLint import 금지) | Task 1 전체, `eslint.config.js` | `CORE-3: 기록 기능·촬영 화면에서 갤러리 선택 모듈 import는 에러` |
| 내 제목(`custom_title`)·사람 이름이 글자판에 섞임 | 내 기록 목록 행(`custom_title` 포함)을 `captionParts`에 통째로 넘기면, Task 5에서 합친 mp4를 그룹에 공유할 때 나만 보는 제목이 남에게 보임 | ★ 입력 타입에 제목·이름 칸이 없고, 테스트는 `custom_title`·`display_name`이 더 붙은 객체를 넘겨도 `CaptionParts`와 `ClipCaption` 글자에 그 값이 없음을 단언(M7-T3 review) | Task 3 Step 1, `src/features/reel/caption.ts`, `components/clip-caption.tsx` | `REEL-R4: 개인 제목·사람 이름은 받지도 넣지도 않음` |
| 내 기록 목록 줄 형식이 바뀌어 제목이 끼어듦 | `formatOverlay`를 옮기다 줄 만드는 방식이 바뀜(내 화면 안에서만 보여 유출은 없음) | 기존: `view.test.ts` 기대값을 그대로 둠 | Task 3 Step 5, `src/features/my-records/view.ts` | `REEL-R4: 오버레이 KST 시각과 단위` |
| 입력값(금액 등)이 로그에 남음 | 글자판을 그리다 실패할 때 `parts`·`values`를 console·Sentry에 찍음 | 기존: 순수 함수와 화면 부품뿐이고 로그 호출 없음 | `caption.ts`, `clip-caption.tsx` | `REEL-R4: 글자판을 만들고 그리는 동안 입력값을 로그에 남기지 않음` |
| 가로 화면을 넣다 갤러리 영상이 들어오는 길 | 가로 화면을 고치거나 `expo-screen-orientation`을 넣으면서 파일 고르기 경로가 같이 들어온다 | 기존: Task 2는 화면 방향만 잠그고 파일 고르기를 넣지 않음. 기록 쪽 갤러리 모듈 import는 ESLint 에러(원칙 3)(M7-T2 review) | Task 2 Step 2, `camera.tsx`, `eslint.config.js` | `CORE-3: 기록 기능·촬영 화면에서 갤러리 선택 모듈 import는 에러` |
| 화면을 돌리다 끊긴 클립이 대기열에 들어감 | 방향을 잠그거나 풀 때 촬영 화면이 다시 그려지거나 언마운트되면서 3초가 안 된 파일이 `clip`으로 남는다 | 기존: 언마운트·백그라운드 때 `cancel()`이 돌아 `interrupted`가 되고 파일을 지움(Task 1) | Task 2 Step 2, `capture-logic.ts`, `camera.tsx` | `REC-R2: 3초 전에 cancel되면 결과는 interrupted이고 파일을 지움` |
| 화면 시계 값이 촬영 시각으로 쓰임 | 화면에 띄우는 `cameraLiveClock`(분 단위 문자열)를 `capturedAt`으로 넘기면 기록 시각이 틀어진다 | 기존: `capturedAt`은 촬영이 끝난 때의 `new Date()`(`app/(modals)/record/[challengeId].tsx`)이고 `day_key`는 서버가 계산함(원칙 12). 시계는 화면에만 보여 줌 | Task 2 Step 1·2, `camera-orientation.ts` | `REC-R21: 화면 시계 값은 촬영 시각(capturedAt)에 쓰지 않음` |
| 조회 함수가 기록 RLS를 건너뜀 | 다른 그룹 사용자가 남의 `p_group_id`·`p_challenge_id`로 `member_day_clips`를 직접 불러 기록·`video_path`를 받는다 | 기존: `security invoker`라 `records_select`(같은 그룹 멤버, 차단, 신고 숨김)를 그대로 따르고, 참여자·이름은 `challenge_participants_public`·`public_profiles`로만 읽음 | Task 6 Step 2, `supabase/migrations/20261123000702_member_day_clips.sql` | `REEL-R16: 다른 그룹 사용자가 부르면 0행` |
| 그룹 id와 챌린지 id를 섞어 넣기 | 자기 그룹 id에 남의 그룹 챌린지 id를 붙여 불러 그 챌린지 기록을 받는다 | ★ 구현에서 `challenges.group_id = p_group_id`로 묶고, 테스트가 이 조합도 0행인지 단언 | Task 6 Step 1·2 | `REEL-R16: 다른 그룹 사용자가 부르면 0행` |
| 그룹을 나간 사람이 계속 봄 | 나간 사람이 예전에 알던 그룹·챌린지 id로 계속 불러 남은 멤버의 하루 영상을 본다 | ★ 나간 사람이 그룹 범위·챌린지 범위로 부르면 0행인지 테스트로 단언(`is_group_member`의 `left_at is null`) | Task 6 Step 1, `supabase/tests/member-day-clips.test.ts` | `REEL-R16: 그룹을 나간 사람이 부르면 0행` |
| 차단한 사람이 빈 칸으로 남음 | 기록은 RLS로 빠져도 멤버·참여자 목록에서 온 사람이 "아직 기록 없음" 칸으로 남는다 | 기존: 사람 행에도 `not public.is_blocked_by_me(user_id)` | Task 6 Step 2 | `REEL-R16: 차단한 사람·신고로 숨긴 기록은 빠짐` |
| 신고로 숨긴 기록이 다시 보임 | 숨긴 기록이 멤버별 목록에서 다시 재생된다 | 기존: `records_select`의 `is_hidden_for_me('record', id)`를 invoker로 따름 | Task 6 Step 2 | `REEL-R16: 차단한 사람·신고로 숨긴 기록은 빠짐` |
| 내 제목(`custom_title`)이 새어 나감 | 참여자 조인에서 `custom_title`을 돌려주면 Task 7 그룹 목록에서 남에게 보인다 | 기존: 반환 칸에 `custom_title`이 없고 `challenge_title`은 `challenges.title`만 씀 | Task 6 Step 1·2 | `REEL-R16: custom_title을 돌려주지 않음` |
| 로그인하지 않은 호출 | anon 키만으로 RPC를 부른다 | 기존: `revoke all from public, anon; grant execute to authenticated`, `search_path ''` | Task 6 Step 2 | `REEL-R16: anon 실행 거부` |
| (Task 8) 함수를 다시 쓰다 신고 권한 검사가 빠짐 | `report_content`를 옛 정의에서 고치다 멤버 확인이 빠지면 비멤버·나간 사람이 다른 그룹 콘텐츠를 신고해 자동 숨김을 일으킨다 | 기존: 최신 정의(`20261123000414_reports.sql:186`)를 복사해 댓글 분기만 뺌. definer·`search_path ''`·grant 그대로 | Task 8 Step 2, `supabase/migrations/20261123000703_drop_comments.sql` | `SOC-R4: 비멤버의 report_content는 not_member` |
| (Task 8) 나간 사람의 신고 | 그룹을 나간 사람이 옛 그룹 콘텐츠를 신고한다 | 기존: `report_content`의 `is_group_member` 확인 유지 | Task 8 Step 2 | `SOC-R4: 그룹을 나간 사람은 그 그룹 콘텐츠를 신고할 수 없음` |
| (Task 8) 'comment' 신고와 숨김이 남음 | 옛 'comment' 행이 남아 check 변경이 실패하거나 `report_content('comment', …)`가 계속 받아진다 | 기존: `reports`·`report_hides`·`hidden_contents`의 'comment' 행을 지운 뒤 check를 좁힘 | Task 8 Step 2 | `SOC-R5: target_type 'comment' 신고는 거부` |
| (Task 8) 옛 댓글 신고 행 정리 | 정리 없이 표만 지우면 가리킬 대상 없는 신고·숨김 행이 남는다 | 기존: 같은 마이그레이션에서 지움 | Task 8 Step 2 | `SOC-R5: 댓글 대상 옛 신고·hidden_contents 행이 지워짐` |
| (Task 8) 댓글 표가 없어져 계정·기록 삭제가 실행 중 실패 | plpgsql은 실행할 때 표를 찾으므로 `purge_empty_day_reel`·`delete_account_data`에 `comments` 줄이 남으면 탈퇴 때 오류가 나 프로필·기록·푸시 토큰이 남는다(SOC-R7) | ★ `purge_empty_day_reel`·`delete_account_data`를 다시 만들어 댓글 줄을 뺌. 삭제 테스트는 이름에서 "댓글"만 빼고 단언은 그대로 | Task 8 Step 2, `supabase/tests/account-deletion.test.ts` | `SOC-R13: delete_account_data 두 번 실행해도 오류 없고 결과 같음` |
| (Task 8) 하루 영상 정리 회귀 | 마지막 기록을 지워도 하루 영상 리액션이 남는다 | ★ 위와 같음 | Task 8 Step 2 | `REC-R12: 그날 마지막 기록을 지우면 하루 영상 리액션 0행` |
| (Task 8) 버린 댓글 RPC가 남음 | `add_comment`·`delete_comment`는 `authenticated`에 열린 definer 함수라 표가 없어진 뒤에도 남는다 | ★ 마이그레이션에서 두 함수를 `drop function` | Task 8 Step 2 | `SOC-R2: comments 테이블이 없음` |
| (Task 8) 신고 숨김 테스트가 약해짐 | `reports.test.ts`에서 댓글 부분을 지우다 records·messages 0행 단언까지 빠지면 숨김 회귀를 못 잡는다 | ★ 테스트 이름에서 `comments`만 빼고 records·messages 단언은 그대로 | Task 8 Step 2, `supabase/tests/reports.test.ts` | `SOC-R5: 신고 후 신고한 사람의 records·messages에서 대상 0행, 다른 사람은 그대로` |
| (Task 8) 리액션 RLS·검증이 같이 사라짐 | 공유 파일을 정리하다 리액션 정책·`social_target_group`을 건드리면 다른 그룹 대상에 리액션할 수 있다 | 기존: 리액션 API·테스트 그대로 | Task 8 Step 1·2 | `SOC-R1: 리액션(record·day_reel·message)은 그대로 됨` |
| (Task 7) 다른 그룹 기록이 목록에 나옴 | 조작한 `p_group_id`·`p_challenge_id`로 목록을 열어 남의 그룹 하루 영상을 본다 | 기존: 목록은 `member_day_clips`(invoker, 그룹·챌린지 묶음)만 읽고 화면에서 사람 칸을 따로 채우지 않는다 | Task 7 `src/features/reel/member-day/queries.ts`, 마이그레이션 702 | `REEL-R16: 다른 그룹 사용자가 부르면 0행` |
| (Task 7) 서명 URL·`video_path`·입력값이 로그에 남음 | 서명이나 재생이 실패할 때 행·URL을 console·Sentry로 보낸다(저장소에 `no-console` 규칙 없음) | ★ 목록 모듈은 console·오류 문구에 행·URL·`values`를 넣지 않고(`e.message` 금지), 테스트가 console을 가로채 실패 경로에서 그 값이 없음을 단언 | Task 7 Step 1·2, `queries.ts`, `MemberDayList.tsx` | `REEL-R16: 서명 실패·재생 실패 때 서명 URL·video_path·입력값을 로그에 남기지 않음` |
| (Task 7) 목록을 열면 모든 영상 서명 URL을 한 번에 발급 | 30명 그룹에서 목록만 열어도 그날 모든 클립의 1시간 URL이 쌓인다(REEL-R16) | ★ 보이는 칸만 서명하고, 테스트가 서명 함수를 목으로 바꿔 안 보이는 칸 경로를 요청하지 않음을 단언 | Task 7 Step 2, `MemberDayList.tsx` | `REEL-R16: 서명 URL은 화면에 보이는 칸의 클립만 요청` |
| (Task 7) 그룹 목록 칸에 개인 제목이 나옴 | `useReelTitle`(내 `custom_title`)을 재사용해 그룹 목록 칸에 나만 정한 제목을 보인다(REEL-R15) | ★ 칸 제목은 행의 `challenge_title`만 쓰고 `useReelTitle`을 부르지 않으며, 테스트가 기본 제목만 있음을 단언 | Task 7 Step 2, `MemberDayList.tsx` | `REEL-R15: 그룹 목록 칸 제목은 기본 제목만, 개인 제목 없음` |
| (Task 7) 그룹 목록에서 남의 클립을 저장·공유 | 그룹 목록 칸에 저장·공유가 생겨 남의 여러 챌린지 기록이 그룹 밖으로 나간다 | 기존: Step 2 요소 트리 테스트 | Task 7 Step 2 | `REEL-R15: 그룹 목록에 저장·공유 버튼 없음` |
| (Task 7) 차단한 사람이 다시 보임 | 화면이 그룹 멤버 목록 등에서 사람 칸을 채워 차단한 사람이 "아직 기록 없음"으로 나타난다 | 기존: 사람 칸은 `groupMemberDays(rows)`가 RPC 행에서만 만든다 | Task 7 `queries.ts` | `REEL-R16: 차단한 사람·신고로 숨긴 기록은 빠짐` |
| (Task 9) 다른 그룹 메시지·기록을 답장 대상으로 넣음 | 두 그룹에 모두 속한 사용자가 API를 직접 불러 A방 답장에 B방 기록 id를 넣는다 | 기존(계획): `before insert` 트리거(`security definer`, `search_path ''`)로 같은 `group_id` 확인, 기록은 `records → challenges.group_id` | Task 9 Step 2, `supabase/migrations/20261123000704_message_replies.sql` | `CHAT-R19: 다른 그룹 메시지·기록을 대상으로 하면 거부` |
| (Task 9) 트리거가 대상 내용·위치를 알려 줌 | definer 트리거의 오류 문구가 대상 내용이나 어느 방에 있는지를 돌려준다 | 기존(계획): 존재 여부만 판단, 오류는 `invalid_reply_target` 하나 | Task 9 Step 2 | `CHAT-R19: 다른 그룹 메시지·기록을 대상으로 하면 거부` |
| (Task 9) 그룹 밖 사람이 오류 차이로 대상이 남았는지 알아냄 | 나간 사람이 예전 기록 id와 그 그룹 id로 답장을 넣어 본다. BEFORE 트리거가 RLS보다 먼저 돌아 대상이 있으면 `42501`, 없으면 `P0001`이 나온다 | ★ `reply_kind`가 있으면 트리거 맨 앞에서 `is_group_member(new.group_id)`를 먼저 보고, 아니면 같은 `invalid_reply_target` | Task 9 Step 1·2 | `CHAT-R19: 그룹 밖 사용자가 답장을 넣으면 대상이 있든 없든 같은 거부` |
| (Task 9) image·system 메시지에 답장 칸을 붙임 | 사진 답장(범위 밖)이나 system 메시지에 대상을 붙인다 | 기존(계획): check로 답장 칸이 있으면 `type = 'text'`만, 기존 insert 정책이 system을 막음 | Task 9 Step 2 | `CHAT-R19: image·system 메시지는 답장이 될 수 없음` |
| (Task 9) 대상 두 개, 종류와 칸이 어긋남 | `reply_kind = 'message'`에 기록 id를 넣어 확인을 비켜 간다 | 기존(계획): 대상 하나만 받는 check, 트리거가 종류와 칸 짝 확인 | Task 9 Step 2 | `CHAT-R19: 대상 두 개를 함께 넣으면 거부` |
| (Task 9) 저장 뒤 답장 대상을 바꿈 | 같은 방 대상으로 저장한 뒤 고치는 길로 다른 그룹 대상으로 바꾼다 | 기존(계획): messages update 정책 없음 + `before update of reply_*` 트리거가 대상 칸을 null로 바꾸는 것만 허용(`on delete set null`), 탈퇴 익명화는 통과 | Task 9 Step 1·4 | `CHAT-R19: 답장 칸은 저장 뒤 바꿀 수 없음` |
| (Task 9) 탈퇴 익명화가 답장 막기에 걸림 | 답장을 쓴 사람이 탈퇴할 때 `delete_account_data`의 messages 갱신이 실패한다 | 기존(계획 Step 4): 답장 칸이 바뀔 때만 거부 | Task 9 Step 4 | `CHAT-R19: 작성자가 탈퇴해도(delete_account_data) 답장 행과 답장 칸은 그대로 남음` |
| (Task 9) 컬럼 권한이 넓어짐 | 답장 칸을 넣게 하려고 표 전체 `grant insert`를 주면 앱이 `created_at`·`ref_*`·`system_kind`를 넣어 가짜 활동 소식을 만든다 | ★ `grant insert (reply_to_message_id, reply_to_record_id, reply_kind)` 세 칸만, 표 전체·update grant 없음 | Task 9 Step 2 | `CHAT-R19: 같은 방 메시지·기록에 답장 INSERT 허용` |
| (Task 9) `chat_messages` view를 다시 만들다 RLS가 빠짐 | 새 칸을 담으려고 view를 다시 만들 때 `security_invoker = true`를 빠뜨려 누구나 모든 그룹 메시지를 읽는다 | ★ `security_invoker = true`와 revoke/grant를 그대로 유지, 테스트가 `messages`·`chat_messages` 둘 다 0행 단언 | Task 9 Step 2 | `CHAT-R19: 다른 그룹 사용자는 답장 행을 못 읽음(기존 RLS)` |
| (Task 9) 원래 것을 지울 때 삭제가 막히거나 내용이 남음 | FK가 대상 칸을 바꾸는 갱신이 막기 트리거에 걸려 기록 삭제가 실패한다(REC-R12 회귀) | 기존(계획): `on delete set null`은 허용, `reply_kind`는 남김, 미리보기 내용은 복사하지 않음 | Task 9 Step 1·4 | `CHAT-R19: 원래 메시지·기록을 지우면 칸은 null이고 reply_kind는 남음` |

| (Task 10) 차단한 사람의 메시지가 답장 미리보기로 다시 보임 | 내가 차단한 사람의 메시지에 다른 멤버가 답장하면, 붙은 미리보기에 그 사람의 이름과 글 첫 줄이 보인다. `messages_select`는 차단한 사람의 행을 거르지 않고 `chat_messages.is_blocked_sender` 표시만 붙인다 | ★ 미리보기 메시지는 `chat_messages`(또는 표시가 붙은 캐시 행)에서만 읽고, `quoteView`는 `is_blocked_sender`면 `hidden`(이름·내용 없음). `messages` 표에서 직접 읽지 않는다 | Task 10 Step 1·2, `src/features/chat/reply.ts`, `queries.ts`, `ReplyQuote.tsx` | `CHAT-R19: 차단한 사람의 메시지를 붙인 답장은 "볼 수 없는 메시지예요"이고 이름·내용이 없음` |
| (Task 10) 차단한 뒤에도 이미 열린 미리보기가 남음 | 화면을 연 채 그 사람을 차단해도 미리보기 캐시는 `setChatSenderBlocked`가 고치지 않아 내용이 계속 보인다 | ★ 미리보기 캐시도 차단·해제 때 `setChatSenderBlocked`로 함께 고친다 | Task 10 Step 2, `reply.ts`, `blocked.ts` | `CHAT-R19: 차단하면 이미 보이던 붙은 메시지도 바로 "볼 수 없는 메시지예요"` |
| (Task 10) 차단·신고로 숨긴 기록이 미리보기로 보임 | 숨긴 기록에 단 답장에서 썸네일·이름·제목이 보이거나 눌렀을 때 하루 영상이 열린다 | 기존: 미리보기는 기존 조회(RLS)로 읽는다. `records_select`(0414)가 차단·신고 숨김을 거르므로 0행이면 `hidden`이고 이동하지 않는다. definer RPC로 읽지 않는다 | Task 10 Step 1·2, `reply.ts` | `CHAT-R19: 지워졌으면 "지워진 메시지예요"/"지워진 기록이에요", 볼 수 없으면 "볼 수 없는 …"이고 눌러도 이동 없음` |
| (Task 10) 원래 내용을 복사해 저장 | 앱이 미리보기 글을 답장 행에 함께 넣어 원래 것을 숨기거나 지운 뒤에도 내용이 남는다 | 기존: Step 2 "복사하지 않음". DB는 답장 칸 셋에만 `grant insert`(704). 보내는 것은 `reply_kind`와 대상 id뿐이다 | Task 10 Step 1, `queries.ts` `sendMessage`, `sender.ts` | `CHAT-R19: 보내면 reply_kind와 대상 id가 실림, 다시 보내기에도 그대로` |
| (Task 10) 다른 그룹 기록을 붙이는 링크 | 조작한 `/group/<A>?replyRecord=<B그룹 기록>` 링크로 A방에 B방 기록을 붙여 보낸다 | 기존: Task 9 트리거가 `invalid_reply_target`으로 거부한다. 화면에는 `strings.ts` 문장만 보인다(`e.message` 금지) | Task 9 마이그레이션 704, Task 10 Step 2 | `CHAT-R19: 다른 그룹 메시지·기록을 대상으로 하면 거부` |
| (Task 10) 미리보기에 개인 제목이 나옴 | 기록 미리보기에 다른 사람의 `custom_title`이 보인다 | 기존: 미리보기는 챌린지 기본 제목(`challenges.title`)만 쓴다 | Task 10 Step 1, `ReplyQuote.tsx` | `CHAT-R19: 메시지 미리보기는 이름과 한 줄(사진은 "사진"), 기록은 썸네일·이름·기본 제목·시각` |
### 제안하지 않은 것
- 서버에서 실제 영상 길이 확인 — 원칙 8(서버 영상 처리 없음)과 충돌한다. 버킷 `file_size_limit` 6MB가 크기를 이미 막는다.
- `records` 버킷 크기 상한을 약 1MB로 낮추기 — Task 1 범위가 아니고 설계에 정한 값이 없다.
- 녹화 파일 경로를 로그에 남기지 않는다는 테스트 — Task 1은 로그를 더하지 않고 스크린 리더 알림에도 경로가 없다.
- `not valid`로 옛 데이터를 다시 검사하지 않는 점 — 기록은 고칠 수 없고(REC-R12) 옛 데이터는 개발용이다.
- 메모·입력값 글자 이스케이프 — RN `Text`로 그려 주입 경로가 없다.
- 메모 길이 상한 새로 두기 — DB 기존 제약과 REC-R18이 맡고, 이 Task는 배치만 다룬다.
- 글자판 워터마크·위변조 방지 표시 — 설계·원칙 근거와 공격 시나리오가 없다.
- (M7-T2) `topText`를 로그에 남기지 않는다는 테스트 — Task 2는 로그 호출을 더하지 않고 이 값을 넘기는 쪽(M8)이 아직 없다.
- (M7-T2) `topText` 글자 이스케이프 — RN `Text`로 그려 주입 경로가 없다.
- (M7-T2) 회전값으로 영상 메타데이터를 속이는 경우 — 공격 시나리오가 없는 품질 문제이고 회전값 테스트가 맡는다.
- (M7-T2) 새 의존성 `expo-screen-orientation` 점검 — 화면 방향만 다루고 권한·비밀값이 없다.
- (Task 6) `member_day_clips`의 `p_day_key` 범위 제한 — 보이는 기록은 RLS가 정해 범위 밖 날짜로 더 보이는 것이 없다. 날짜 이동 제한은 Task 7 화면 규칙이다.
- (Task 6) 보관 기간이 지난 클립의 `video_path` 빼기 — Storage 객체가 지워져 있고 Storage 정책이 멤버만 읽게 한다.
- (Task 6) `left` 칸 노출 — 나간 멤버 여부는 이미 `group_members_select`로 같은 그룹 멤버에게 보인다(GRP-R16).
- (Task 6) 함수가 invoker인지 직접 검사하는 테스트 — 0행·차단·숨김 테스트가 definer로 바뀌는 회귀를 잡는다.
- (Task 8) `operator-notice.ts`의 `comment` 이름표 정리 — 화면 문구일 뿐 공격 경로가 없다(Step 3·7에서 함께 정리).
- (Task 8) `is_hidden_for_me`에 종류 허용 목록 두기 — 참·거짓만 돌려주고 'comment' 행은 지워져 새는 것이 없다. 그래서 이 함수는 고치지 않는다.
- (Task 8) 앱 `hide-in-cache`·신고 스키마의 별도 보안 테스트 — 편의용이고 DB check가 최종 판정한다(원칙 7).
- (Task 7) `start=<recordId>` 쿼리 검증 — 하루 영상 화면은 RLS로 읽은 클립 가운데 시작 위치만 고른다.
- (Task 7) 날짜 화살표 범위를 보안 대응으로 보기 — 보이는 기록은 RLS가 정하고 범위는 화면 규칙(Step 1 테스트)이다.
- (Task 7) 서명 URL 만료 줄이기 — REEL-R13에서 1시간으로 정했다.
- (Task 7) 리액션·[답장] — 리액션은 기존 RLS, [답장] 대상 확인은 Task 9 트리거가 맡는다(Task 9·10 검토).
- (Task 9) 같은 방에서 내가 숨기거나 차단한 대상에 답장 막기 — 내용이 나가지 않고 다른 사람은 각자 권한대로 본다(CHAT-R19).
- (Task 9) 같은 방 멤버가 숨겨진 메시지의 존재를 알아냄 — id를 알려면 이미 봤어야 하고 내용은 돌려주지 않는다.
- (Task 9) 답장 푸시 본문 점검 — CHAT-R8과 같은 경로이고 푸시 트리거는 바뀌지 않는다.
- (Task 9) 자기 자신에게 답장 — 대상이 아직 없어 트리거가 거부하고 이득이 없다.
- (Task 9) 트리거 함수 `execute` 회수 별도 테스트 — 트리거 전용이고 `revoke`를 하며, 거부 테스트가 동작 회귀를 잡는다.
- (Task 10) 붙은 기록 썸네일 서명 URL·경로 로그 테스트 — chat·social·reel에 console·Sentry 호출이 없고 이 Task도 로그를 더하지 않는다.
- (Task 10) `invalid_reply_target` 노출 별도 테스트 — 고정 코드 문자열뿐이고 `e.message` 금지는 Step 2에 있다.
- (Task 10) `replyRecord` 쿼리 값을 앱에서 미리 확인 — 읽기는 RLS, 저장 판정은 Task 9 트리거가 맡는다(원칙 7).
- (Task 10) "그 위치까지 불러오기" 반복 상한 — 볼 수 없는 대상은 이동하지 않고, 일어나도 내 기기 안의 일이다.

다음 단계로 넘길 것: 쪽지 글(`topText`) 새김 범위는 M8 보안 검토에서(#252).

(Task 2~12는 각 작업자가 `review M7 T<k>`로 이 표에 행을 덧붙인다. 볼 곳: Task 6 조회 함수가 `records_select`를 우회하지 않는지, Task 8 신고·숨김 함수 수정, Task 9 같은 방 확인 트리거와 대상 존재 노출, Task 5 임시 PNG 정리.)

## HUMAN-GATE 상태

| ID | 단계 | 상태 | blocks | 산출물 | 이슈 |
|---|---|---|---|---|---|
| M7-T4 | M7 | 남음 | M7-T11 | `clip-merger` iOS 그림 덮기 Mac 빌드 확인(Task 11 Step 2에서 함께) | #254 |
| M7-T4-S3 | M7 | 남음 | M7-T11 | `clip-merger` iOS 그림 층 코드 Mac 빌드 확인(Task 11 Step 2에서 함께) | #258 |
| M7-T11-S2 | M7 | 남음 |  | M7 iOS(Mac 빌드) 확인 | #255 |
| M7-T11-S3 | M7 | 남음 |  | M7 실기기 2대 확인 | #256 |
| M7-T12-S1 | M7 | 남음 | M7-T11 | 마이그레이션 701~704 호스팅 DB 반영과 타입 다시 생성 | #257 |

## 보안 확인

| 위험 | 대응 전(이 대응이 없으면 생기는 일) | 대응 후 | 구현 | 테스트 | 판정 |
|---|---|---|---|---|---|
| 내 제목(`custom_title`)·사람 이름이 글자판에 섞임 | 내 기록 행을 통째로 넘기면 나만 보는 제목·이름이 글자판에 그려지고, Task 5에서 그룹에 공유하는 mp4에 남음 | 입력 타입이 `captured_at`·`values`·`memo`만 받고, 출력 `CaptionParts`에도 제목·이름 칸이 없음 | `src/features/reel/caption.ts:46`, `components/clip-caption.tsx` | `REEL-R4: 개인 제목·사람 이름은 받지도 넣지도 않음` | 구현됨 |
| 내 기록 목록 줄 형식이 바뀌어 제목이 끼어듦 | `formatOverlay`를 옮기다 목록 줄에 제목이 섞임(내 화면 안에서만 보임) | `formatOverlay`가 `captionParts`의 시각·입력값만으로 줄을 만들고, 기대값은 그대로 | `src/features/reel/caption.ts:60`, `src/features/my-records/view.ts:68` | `REEL-R4: 오버레이 KST 시각과 단위` | 구현됨 |
| 입력값(금액 등)이 로그에 남음 | 글자판을 그리다 실패하면 `parts`·`values`가 console·Sentry에 찍힘 | 글자판 모듈에 로그·오류 보고 호출이 없고, 만들고 그리는 동안 console이 불리지 않음을 테스트가 단언 | `src/features/reel/caption.ts`, `components/clip-caption.tsx`, `src/features/reel/caption-security.test.ts` | `REEL-R4: 글자판을 만들고 그리는 동안 입력값을 로그에 남기지 않음` | 구현됨 |
| 앱을 거치지 않고 길이를 속여 저장 | API를 직접 불러 `duration_ms` 2400·3600을 넣을 수 있음 | DB check `2500~3500 not valid`, 옛 제약은 지움 | `supabase/migrations/20261123000701_record_duration_3s.sql:4-6` | `REC-R2: duration_ms 2400·3600 INSERT 거부, 3000 허용` | 구현됨 |
| 3초가 안 된 클립이 길이 보정으로 DB 검사를 통과 | 녹화기가 1.2초에 스스로 끝나도 2500으로 올려 맞춰 저장됨 | `clampDurationMs`는 상한만 자름. 3초 타이머 전에 녹화기가 끝나거나 잰 길이가 2500 미만이면 파일을 지우고 `interrupted` | `src/features/records/capture-logic.ts` | `REC-R2: 녹화기가 2500ms 전에 스스로 끝나면 clip이 아니라 interrupted이고 파일을 지움` | 구현됨 |
| 중간에 끊긴 클립이 대기열로 들어감 | 백그라운드로 가면 덜 찍힌 파일이 올라감 | `cancel()`이면 `interrupted`, 늦게 나온 파일도 지움. 백그라운드·언마운트에서 `cancel()` | `capture-logic.ts`, `src/features/records/camera.tsx` | `REC-R2: 3초 전에 cancel되면 결과는 interrupted이고 파일을 지움` | 구현됨 |
| 갤러리 영상이 들어오는 길 | 촬영 대신 파일을 고르는 경로가 생김 | diff에 파일 고르기 없음, 기록 쪽 갤러리 모듈 import는 ESLint 에러 | `eslint.config.js:27-32` | `CORE-3: 기록 기능·촬영 화면에서 갤러리 선택 모듈 import는 에러` | 구현됨 |
| 가로 화면을 넣다 갤러리 영상이 들어오는 길(M7-T2) | `expo-screen-orientation`을 넣거나 화면을 고치는 김에 파일 고르기 경로가 생겨 찍지 않은 영상이 기록이 됨 | 새 파일·바뀐 촬영 화면에 선택 모듈 import 없음, 기록 쪽 갤러리 import는 ESLint 에러 | `eslint.config.js`, `src/features/records/camera.tsx` | `CORE-3: 기록 기능·촬영 화면에서 갤러리 선택 모듈 import는 에러` | 구현됨 |
| 화면을 돌리다 끊긴 클립이 대기열에 들어감(M7-T2) | 방향 잠금·해제 때 화면이 언마운트되면서 3초가 안 된 파일이 `clip`으로 남음 | 언마운트·컨트롤러 재생성 때 `cancel()` → `interrupted`, 파일 삭제, 언마운트 뒤 결과 무시 | `src/features/records/camera.tsx` | `REC-R2: 3초 전에 cancel되면 결과는 interrupted이고 파일을 지움` | 구현됨 |
| 화면 시계 값이 촬영 시각으로 쓰임(M7-T2) | 분 단위 문자열 `cameraLiveClock`이 `capturedAt`으로 넘어가 기록 시각이 틀어짐 | 시계는 촬영 화면 표시에만 쓰이고, `capturedAt`은 클립을 받은 때의 `new Date()`. 테스트가 시계 사용처와 촬영 시각 출처를 단언 | `src/features/records/camera.tsx`, `app/(modals)/record/[challengeId].tsx` | `REC-R21: 화면 시계 값은 촬영 시각(capturedAt)에 쓰지 않음` | 구현됨 |
| 조회 함수가 기록 RLS를 건너뜀 | 다른 그룹 사용자가 남의 id로 불러 기록과 `video_path`를 받음 | `security invoker`라 `records`·`challenges`·`group_members`·`challenge_participants_public`·`public_profiles` 권한을 그대로 따르고 비멤버는 0행 | `supabase/migrations/20261123000702_member_day_clips.sql:29` | `REEL-R16: 다른 그룹 사용자가 부르면 0행` | 구현됨 |
| 그룹 id와 챌린지 id를 섞어 넣기 | 자기 그룹 id에 다른 그룹 챌린지 id를 붙여 그 챌린지 기록을 받음 | 기록 쪽·참여자 쪽 모두 `c.group_id = p_group_id`로 묶음 | `supabase/migrations/20261123000702_member_day_clips.sql:37,52` | `REEL-R16: 두 그룹 멤버가 그룹 id와 다른 그룹 챌린지 id를 섞으면 0행` | 구현됨 |
| 그룹을 나간 사람이 계속 봄 | 예전에 알던 id로 남은 멤버의 하루 영상을 계속 봄 | `records_select`가 현재 멤버만 통과, 사람 목록도 `left_at is null` 멤버만 | `supabase/migrations/20261123000702_member_day_clips.sql:45,51` | `REEL-R16: 그룹을 나간 사람이 부르면 0행` | 구현됨 |
| 차단한 사람이 빈 칸으로 남음 | 차단한 사람이 "아직 기록 없음" 칸으로 남음 | 사람 행에도 `not public.is_blocked_by_me(user_id)` | `supabase/migrations/20261123000702_member_day_clips.sql:56` | `REEL-R16: 차단한 사람·신고로 숨긴 기록은 빠짐` | 구현됨 |
| 신고로 숨긴 기록이 다시 보임 | 숨긴 기록이 멤버별 목록에서 다시 재생됨 | invoker라 `records_select`의 숨김 조건을 그대로 따름 | `supabase/migrations/20261123000702_member_day_clips.sql:29,35` | `REEL-R16: 차단한 사람·신고로 숨긴 기록은 빠짐` | 구현됨 |
| 내 제목(`custom_title`)이 새어 나감 | 그룹 목록에서 남의 개인 제목이 보임 | 반환 칸에 `custom_title`이 없고 제목은 `challenges.title`만 | `supabase/migrations/20261123000702_member_day_clips.sql:12-26` | `REEL-R16: custom_title을 돌려주지 않음` | 구현됨 |
| 로그인하지 않은 호출 | anon 키만으로 RPC를 부름 | `revoke all from public, anon; grant execute to authenticated`, `search_path ''` | `supabase/migrations/20261123000702_member_day_clips.sql:91-92` | `REEL-R16: anon 실행 거부` | 구현됨 |
| (T8) 함수를 다시 쓰다 신고 권한 검사가 빠짐 | 그룹 밖 사람이 다른 그룹 콘텐츠를 신고해 자동 숨김을 일으킴 | 최신 정의와 비교해 댓글 분기만 빠짐. definer·`search_path ''`·`is_group_member`·revoke/grant 그대로 | `supabase/migrations/20261123000703_drop_comments.sql:26-89` | `SOC-R4: 비멤버의 report_content는 not_member` | 구현됨 |
| (T8) 나간 사람의 신고 | 나간 사람이 옛 그룹 콘텐츠를 신고 | `is_group_member` 확인 유지 | `supabase/migrations/20261123000703_drop_comments.sql:63-65` | `SOC-R4: 그룹을 나간 사람은 그 그룹 콘텐츠를 신고할 수 없음` | 구현됨 |
| (T8) 'comment' 신고와 숨김이 남음 | `report_content('comment', …)`가 계속 받아짐 | 함수 허용 목록과 세 표 check를 좁힘 | `supabase/migrations/20261123000703_drop_comments.sql:13-21,41` | `SOC-R5: target_type 'comment' 신고는 거부` | 구현됨 |
| (T8) 옛 댓글 신고 행 정리 | 가리킬 대상 없는 신고·숨김 행이 남음 | check를 바꾸기 전에 세 표에서 지움 | `supabase/migrations/20261123000703_drop_comments.sql:9-11` | `SOC-R5: 댓글 대상 옛 신고·hidden_contents 행이 지워짐` | 구현됨 |
| (T8) 표가 없어져 계정·기록 삭제가 실행 중 실패 | 탈퇴 때 오류가 나 프로필·기록·토큰이 남음 | `purge_empty_day_reel`·`delete_account_data`를 댓글 줄 없이 다시 만듦, 권한도 다시 적음 | `supabase/migrations/20261123000703_drop_comments.sql:95-116,123-206` | `SOC-R13: delete_account_data 두 번 실행해도 오류 없고 결과 같음` | 구현됨 |
| (T8) 하루 영상 정리 회귀 | 마지막 기록을 지워도 하루 영상 리액션이 남음 | 위와 같음 | `supabase/migrations/20261123000703_drop_comments.sql:111-113` | `REC-R12: 그날 마지막 기록을 지우면 하루 영상 리액션 0행` | 구현됨 |
| (T8) 버린 댓글 RPC가 남음 | authenticated에 열린 definer 함수가 남음 | 두 함수를 `drop function` | `supabase/migrations/20261123000703_drop_comments.sql:210-212` | `SOC-R2: comments 테이블이 없음` | 구현됨 |
| (T8) 신고 숨김 테스트가 약해짐 | 숨김이 되살아나도 테스트가 못 잡음 | records·messages·chat 0행 단언 그대로 | `supabase/tests/reports.test.ts:74-92` | `SOC-R5: 신고 후 신고한 사람의 records·messages에서 대상 0행, 다른 사람은 그대로` | 구현됨 |
| (T8) 리액션 RLS·검증이 같이 사라짐 | 다른 그룹 대상에 리액션할 수 있음 | 리액션 정책·`social_target_group` 그대로, 그룹 범위 테스트 유지 | `supabase/tests/reactions.test.ts:147,154` | `SOC-R1: 리액션(record·day_reel·message)은 그대로 됨` | 구현됨 |
| (Task 7) 다른 그룹 기록이 목록에 나옴 | 바꿔 넣은 `p_group_id`·`p_challenge_id`로 목록을 열면 남의 그룹 하루 영상을 봄 | 목록은 `member_day_clips`(invoker, 그룹·챌린지 묶음)만 읽고 다른 그룹·섞은 id는 0행 | `src/features/reel/member-day/queries.ts:150`, `supabase/migrations/20261123000702_member_day_clips.sql` | `REEL-R16: 다른 그룹 사용자가 부르면 0행` | 구현됨 |
| (Task 7) 서명 URL·`video_path`·입력값이 로그에 남음 | 서명·재생 실패 때 URL·경로·금액이 console이나 오류 문구로 나감 | 서명 실패는 일반 문구로 던지고 재생 실패는 안내 뒤 다음 클립, console 호출 없음 | `src/features/reel/member-day/queries.ts:162`, `src/features/reel/member-day/cell-controller.ts:81` | `REEL-R16: 서명 실패·재생 실패 때 서명 URL·video_path·입력값을 로그에 남기지 않음` | 구현됨 |
| (Task 7) 목록을 열면 모든 영상 서명 URL을 한 번에 발급 | 30명 그룹에서 목록만 열어도 그날 모든 클립의 1시간 URL이 발급됨 | 칸이 화면에 보일 때만 서명 요청 | `src/features/reel/member-day/hooks.ts:27`, `src/features/reel/member-day/MemberDayList.tsx:188` | `REEL-R16: 서명 URL은 화면에 보이는 칸의 클립만 요청` | 구현됨 |
| (Task 7) 그룹 목록 칸에 개인 제목이 나옴 | 나만 정한 제목이 남에게 보임 | 칸 제목은 행의 `challenge_title`만, `useReelTitle` 안 씀 | `src/features/reel/member-day/MemberDayList.tsx:324`, `src/features/reel/member-day/queries.ts:72` | `REEL-R15: 그룹 목록 칸 제목은 기본 제목만, 개인 제목 없음` | 구현됨 |
| (Task 7) 그룹 목록에서 남의 클립을 저장·공유 | 남의 여러 챌린지 기록이 그룹 밖으로 나감 | 칸·머리에는 소리·크게 보기·재생 버튼만 | `src/features/reel/member-day/MemberDayList.tsx:296` | `REEL-R15: 그룹 목록에 저장·공유 버튼 없음` | 구현됨 |
| (Task 7) 차단한 사람이 다시 보임 | 차단한 사람이 "아직 기록 없음" 칸으로 나타남 | 사람 칸은 RPC 행에서만 만들고 RPC가 사람 행에도 차단을 적용 | `src/features/reel/member-day/queries.ts:89`, 마이그레이션 702 | `REEL-R16: 차단한 사람·신고로 숨긴 기록은 빠짐` | 구현됨 |
| (Task 9) 다른 그룹 메시지·기록을 답장 대상으로 넣음 | 두 방에 다 속한 사람이 A방 답장에 B방 기록을 붙인다 | definer 트리거가 같은 `group_id` 확인(기록은 `records → challenges.group_id`) | `supabase/migrations/20261123000704_message_replies.sql:33` | `CHAT-R19: 다른 그룹 메시지·기록을 대상으로 하면 거부` | 구현됨 |
| (Task 9) 트리거가 대상 내용·위치를 알려 줌 | 오류 문구에 대상 내용이나 어느 방인지가 나간다 | `exists`만 보고 오류는 `invalid_reply_target` 하나 | `supabase/migrations/20261123000704_message_replies.sql:60` | `CHAT-R19: 다른 그룹 메시지·기록을 대상으로 하면 거부` | 구현됨 |
| (Task 9) 그룹 밖 사람이 오류 차이로 대상이 남았는지 알아냄 | 나간 사람이 예전 id로 넣어 보고 42501·P0001 차이로 대상이 남았는지 안다 | 대상을 보기 전에 `is_group_member(new.group_id)`로 같은 오류 | `supabase/migrations/20261123000704_message_replies.sql:54` | `CHAT-R19: 그룹 밖 사용자가 답장을 넣으면 대상이 있든 없든 같은 거부` | 구현됨 |
| (Task 9) image·system 메시지에 답장 칸을 붙임 | 사진 답장(범위 밖)이나 가짜 system 답장이 생긴다 | check `messages_reply_text_only` + 기존 insert 정책 | `supabase/migrations/20261123000704_message_replies.sql:16` | `CHAT-R19: image·system 메시지는 답장이 될 수 없음` | 구현됨 |
| (Task 9) 대상 두 개, 종류와 칸이 어긋남 | `reply_kind='message'`에 기록 id를 넣어 확인을 비켜 간다 | check `messages_reply_single_target` + 트리거의 종류·칸 짝 확인 | `supabase/migrations/20261123000704_message_replies.sql:15` | `CHAT-R19: 대상 두 개를 함께 넣으면 거부` | 구현됨 |
| (Task 9) 저장 뒤 답장 대상을 바꿈 | 같은 방 대상으로 저장한 뒤 다른 그룹 대상으로 바꾼다 | update 정책 없음 + `before update of reply_*` 트리거는 null로 바꾸기만 허용 | `supabase/migrations/20261123000704_message_replies.sql:98` | `CHAT-R19: 답장 칸은 저장 뒤 바꿀 수 없음` | 구현됨 |
| (Task 9) 탈퇴 익명화가 답장 막기에 걸림 | 답장을 쓴 사람이 탈퇴할 때 `delete_account_data`가 실패한다 | 트리거가 `reply_*` 칸이 바뀔 때만 거부 | `supabase/migrations/20261123000704_message_replies.sql:106` | `CHAT-R19: 작성자가 탈퇴해도(delete_account_data) 답장 행과 답장 칸은 그대로 남음` | 구현됨 |
| (Task 9) 컬럼 권한이 넓어짐 | 앱이 `created_at`·`system_kind`를 넣어 가짜 활동 소식을 만든다 | 세 칸만 `grant insert`, update grant 없음 | `supabase/migrations/20261123000704_message_replies.sql:27` | `CHAT-R19: 같은 방 메시지·기록에 답장 INSERT 허용` | 구현됨 |
| (Task 9) `chat_messages` view를 다시 만들다 RLS가 빠짐 | 누구나 모든 그룹 메시지를 읽는다 | `security_invoker = true`와 revoke/grant를 0415 정의 그대로 | `supabase/migrations/20261123000704_message_replies.sql:114` | `CHAT-R19: 다른 그룹 사용자는 답장 행을 못 읽음(기존 RLS)` | 구현됨 |
| (Task 9) 원래 것을 지울 때 삭제가 막히거나 내용이 남음 | 막기 트리거에 걸려 기록 삭제가 실패한다(REC-R12 회귀) | `on delete set null`은 허용하고 `reply_kind`는 남김, 내용 복사 없음 | `supabase/migrations/20261123000704_message_replies.sql:9` | `CHAT-R19: 원래 메시지·기록을 지우면 칸은 null이고 reply_kind는 남음` | 구현됨 |
| (Task 10) 차단한 사람의 메시지가 답장 미리보기로 다시 보임 | 다른 멤버가 차단한 사람 메시지에 답장하면 그 사람의 이름과 첫 줄이 보임 | 미리보기 메시지는 `chat_messages` view(또는 표시 붙은 캐시 행)에서만 읽고 `is_blocked_sender`면 `hidden`(이름·내용 없음, 누를 수 없음) | `src/features/chat/queries.ts:229-238`, `src/features/chat/reply.ts:91`, `src/features/chat/use-reply-lookup.ts` | `CHAT-R19: 차단한 사람의 메시지를 붙인 답장은 "볼 수 없는 메시지예요"이고 이름·내용이 없음` | 구현됨 |
| (Task 10) 차단한 뒤에도 이미 열린 미리보기가 남음 | 화면을 연 채 차단해도 미리보기 캐시에 내용이 남음 | `setChatSenderBlocked`가 `['chat','reply-messages']` 캐시도 고침(차단·해제 모두) | `src/features/chat/blocked.ts:42-46` | `CHAT-R19: 차단하면 이미 보이던 붙은 메시지도 바로 "볼 수 없는 메시지예요"` | 구현됨 |
| (Task 10) 차단·신고로 숨긴 기록이 미리보기로 보임 | 숨긴 기록의 썸네일·이름·제목이 보이거나 누르면 하루 영상이 열림 | `records`를 RLS 조회로만 읽음(definer 아님). 0행이면 `hidden`이고 누를 수 없음 | `src/features/chat/queries.ts:258-262`, `src/features/chat/reply.ts:87` | `CHAT-R19: 지워졌으면 "지워진 메시지예요"/"지워진 기록이에요", 볼 수 없으면 "볼 수 없는 …"이고 눌러도 이동 없음` | 구현됨 |
| (Task 10) 원래 내용을 복사해 저장 | 원래 것을 숨기거나 지운 뒤에도 답장 행에 그 내용이 남음 | insert·다시 보내기에는 `reply_kind`와 대상 id만 실음. DB도 답장 칸 셋에만 insert 권한(704) | `src/features/chat/queries.ts:123`, `src/features/chat/sender.ts:50,96` | `CHAT-R19: 보내면 reply_kind와 대상 id가 실림, 다시 보내기에도 그대로` | 구현됨 |
| (Task 10) 다른 그룹 기록을 붙이는 조작 링크 | `?replyRecord=`로 A방에 B방 기록을 붙여 저장 | Task 9 트리거가 `invalid_reply_target`으로 거부, 앱은 실패한 말풍선만 보이고 `e.message`를 쓰지 않음 | `supabase/migrations/20261123000704_message_replies.sql`, `app/group/[id]/index.tsx` | `CHAT-R19: 다른 그룹 메시지·기록을 대상으로 하면 거부` | 구현됨 |
| (Task 10) 미리보기에 개인 제목이 나옴 | 다른 사람의 `custom_title`이 기록 미리보기에 보임 | `challenges(title)`(기본 제목)만 select, `RecordQuote`에 개인 제목 칸 없음 | `src/features/chat/queries.ts:262`, `src/features/chat/reply.ts:111` | `CHAT-R19: 붙은 메시지는 chat_messages view에서만, 기록은 records RLS 조회와 기본 제목으로 읽는다` | 구현됨 |

## 진행
- 2026-12-03: 설계 승인(`2026-12-03-setlog-recording-design.md`), 수락 기준·용어집·ADR-0036·0035 반영, 계획 작성. 코드 작업 없음.
- 2026-12-03: 계획 사람 승인(DB 길이 2500~3500, `clip-merger` 켜기 포함).
- 2026-12-04: M7-T3 완료(글자판 모델 `captionParts`·부품 `ClipCaption`, 하루 영상·미리보기 교체). 보안 확인 구현됨 3/3.
- 2026-12-04 M7-T1: 3초 고정 녹화 구현(컨트롤러 `press`·`cancel`, 진행 링, 스크린 리더 알림, 녹화 옵션 순수 함수, 마이그레이션 701). Task 1 Step 1~5 끝.
- 2026-12-05 M7-T2: 가로 촬영 화면(양쪽 가로 잠금·세로 복귀, 가운데 KST 시각, `topText` 자리, 오른쪽 가운데 촬영 버튼), 미리보기 16:9, 화면 방향 플러그인. Step 1·2·3·5 끝. Step 4(에뮬레이터 캡처)는 못 함 — 이 worktree에 `.env`가 없고 복사가 권한에 막혔으며 기록 화면까지 가려면 로그인이 필요함. 회전 확인은 Task 11 실기기에서.

- 2026-12-06 M7-T2(마무리): Step 4(에뮬레이터 회전·세로 복귀 확인과 캡처)를 M7-T11 Step 1로 넘기고 체크함(조정자 결정 2026-12-05, M7-T7 선례). Task 2 끝. 코드 변경 없음.
- 2026-12-05 M7-T6: 멤버별 하루 조회 함수 `member_day_clips`(마이그레이션 702, DB 테스트 10개). Task 6 Step 1~3 끝. 보안 확인 구현됨 7/7.
- 2026-12-05 M7-T8: 댓글 없애기(마이그레이션 703, DB 테스트 `drop-comments` 6개, 앱 댓글 화면·쿼리·문구 제거). Task 8 Step 1~7 끝. 보안 확인 구현됨 9/9.
- 2026-12-05 M7-T7: 멤버별 하루 목록(`src/features/reel/member-day/`) 구현, 챌린지 상세·그룹 화면 [챌린지] 칸에 넣음, 하루 영상 `start=<recordId>`. Task 7 Step 1~2 끝, Step 3은 코드만 끝(캡처 못 함), Step 4 미완. 보안 확인 구현됨 6/6. 캡처·에뮬레이터 확인은 #257 반영 뒤 M7-T11 Step 1로 넘김(조정자 결정).
- 2026-12-05 M7-T7(마무리): Step 3 화면 연결 코드가 PR #272에 들어간 것을 확인하고 Step 3·4를 체크함(에뮬레이터 캡처·확인은 M7-T11 Step 1로 넘김). Task 7 끝. 코드 변경 없음.
- 2026-12-05 M7-T9: 답장 DB(마이그레이션 704 `message_replies`, DB 테스트 `message-replies` 9개). Task 9 Step 1~4 끝. 보안 검토 ★ 3건 반영, 보안 확인 구현됨 10/10.
- 2026-12-05 M7-T10: 답장 화면(CHAT-R19) 구현. 메뉴·스크린 리더 [답장], 입력창 위 붙임과 [×], 말풍선 위 미리보기(지워짐·볼 수 없음), 붙은 메시지 위치로 불러와 스크롤·강조, 붙은 기록은 하루 영상 그 클립부터, 멤버별 하루 목록·하루 영상 [답장]. Task 10 Step 1~3 체크(Step 3 에뮬레이터 확인은 M7-T11 Step 1로). 보안 검토 ★ 2건 반영, 보안 확인 구현됨 6/6.

## 알게 된 것
- 2026-12-03: `records.duration_ms`에 DB check(2000~5500)가 있어 3초 고정을 DB에서도 강제할 수 있다(Task 1 Step 3, 범위 2500~3500은 이 계획의 값 — PR `## 사람 확인 필요`).
- 2026-12-03: `clip-merger`는 아직 autolinking에서 빠져 있고 실기기 빌드 전이다. Task 4가 켜고 Task 11이 M4의 미뤄 둔 확인을 겸한다.
- 2026-12-03: 시간마다 찍기 알림은 M8(#225) 챌린지 알림이 대신해 이 계획에 없다.
- 2026-12-04 M7-T1: 지금 `capture-logic.ts`에는 `MIN_RECORD_MS`(2000)·`MAX_RECORD_MS`(5000)·`DB_MAX_DURATION_MS`(5500)·`FINISH_TIMEOUT_MS`·`pickDurationMs`·`clampDurationMs`가 있고 `build-job.ts`가 `clampDurationMs`로 길이를 맞춘다. 3초로 바꾸면 `build-job.test.ts`(`REC-R13: 길이는 DB 상한(5500ms)에 맞춘다`)와 `supabase/tests/records.test.ts:135`(`REC-R3: duration_ms는 2000~5500만`)도 새 기준으로 바뀌어야 한다(Task 1 Files에 넣음). 기존 check는 `20261123000005_records.sql:11`의 이름 없는 컬럼 check라 701에서 실제 제약 이름을 찾아 지운다. `supabase/migrations/`에 `0007xx`(701)·`0008xx`는 아직 없다(`20261123000007`·`000008`은 M1 번호로 다른 것).
- 2026-12-04 M7-T1: 촬영 화면은 이미 `useNotice`식 안내(`showNotice`, `TOAST_MS`)와 `cameraColors`(`stage`·`scrim`·`track`·`onCamera`)를 쓴다. 3초 진행 표시 색도 `cameraColors`에서 고른다. M6-T12(#242)부터 화면 파일의 hex 색과 cancel·destructive 없는 `Alert.alert`는 lint 오류라 "다시 찍어 주세요"는 지금처럼 안내로 보인다. M6-T10(#243)이 쓴 촬영 문구(`camera.hint`·`recordingHint`·`recordButtonLabel`·`recordButtonHint`·`tooShort`)는 누르고 있기 기준이라 Task 1에서 바꾸고 쓰지 않게 된 키는 지운다. 닫기·플래시·앞뒤 전환은 아이콘만이다.
- 2026-12-04 M7-T11: Android 개발 빌드는 M6-T13(#251, #218)대로 SDK `cmake/3.31.6` + `android/local.properties`의 `cmake.dir`로 된다(worktree마다 `prebuild` 뒤 다시, `.env`는 원래 저장소에서 복사만). 에뮬레이터에서 하루 영상이 검게 나와 영상 재생 확인은 실기기에서 한다(M6 알게 된 것).
- 2026-12-04 M7-T12: `src/lib/database.types.ts`의 memo는 CLI 없이 손으로 더한 것이다(#240). 타입을 CLI로 다시 만들 때 형식이 바뀔 수 있고 프로젝트 ref·토큰이 파일·커밋·로그에 섞이지 않는지 본다. Task 1·6·8·9의 타입 변경도 같은 방식이면 손으로 더하고 Task 12에서 한 번에 다시 만든다.
- 2026-12-04 M7-T8: 댓글 삭제 확인 고정 검사가 `scripts/record-delete-safety.test.ts`에 있다(M6-T8). 댓글 화면을 지울 때 그 항목만 빼고(Task 8 Files에 넣음) 기록 삭제 확인 검사는 남긴다.
- 2026-12-04 M7-T1→M7-T2·T3·T5: 컨트롤러는 `press()`·`cancel()`·`isBusy()`만 있고 `CaptureResult`는 `clip`·`interrupted`·`error`다. 3초 타이머 전에 녹화기가 스스로 끝나면 길이와 상관없이 `interrupted`(파일 삭제). 녹화 옵션은 `src/features/records/recording-options.ts`(`{ width: 1280, height: 720 }`, 2Mbps, mp4, 오디오)이고 vision-camera는 크기를 세로 기준으로 받아 `camera.tsx`가 너비·높이를 바꿔 넘긴다(실제 값은 `CommonResolutions.HD_16_9`와 같음). 진행 표시는 `react-native-svg`가 없어 버튼 둘레 12칸 View 링이다. 가로 화면(Task 2)에서 이 링·버튼 배치를 옮길 때 참고.
- 2026-12-04 M7-T1→M7-T12: DB 제약 이름은 `records_duration_ms_check`(확인 테스트 `REC-R2: 옛 길이 제약(2000~5500)이 남지 않고 duration_ms check는 하나뿐`). 701을 호스팅 DB에 반영하면 옛 앱(누르고 있기 2~5초)이 기기 대기열에 남긴 3500ms 초과·2500ms 미만 작업은 23514로 계속 실패한다. 출시 전이라 개발 데이터 문제지만 반영 시점을 새 앱 빌드와 맞춘다.
- 2026-12-04 M7-T1: PRD에 아직 "2~5초", "최대 5초"가 남아 있다(사람 승인 문서라 고치지 않음, 후속 #253).
- 2026-12-04 plan-cascade(#251): 에뮬레이터에서 하루 영상이 검게 나와 메모 겹침을 못 봤다(M6). Task 11 Step 1에서 같으면 실기기(Step 3)로 넘긴다. Android 개발 빌드는 cmake 3.31.6 + `android/local.properties` `cmake.dir`(M6 알게 된 것 #218 해결법). 키보드 가림은 #250.
- 2026-12-04 보안 검토(M7-T3 review) → M7-T5: 글자판 PNG를 임시 폴더에서 지우는지, 실패 때 PNG 경로·입력값을 로그에 남기지 않는지 `REEL-R13` 테스트에서 확인한다.
- 2026-12-04 M7-T3 → M7-T5: `ClipCaption({ parts, width, height })`은 위치를 잡지 않는 width×height 칸이고 크기·여백은 모두 height 비율이다. 새김은 1280×720으로 그리면 된다. 글자는 RN `Text` `allowFontScaling={false}`(큰 글씨 모드와 무관, 앱과 mp4 모양을 같게). width·height가 0 이하면 null.
- 2026-12-04 M7-T3 → M7-T5·M7-T7: 영상 위 위치는 `fitRect(w, h)`(16:9 contain 사각형, `@/src/features/reel`)로 잡는다. 예전 세로 클립도 16:9로 가정한다. 다른 기능은 `@/src/features/reel` index로만 가져온다(lint `import/no-restricted-paths`).
- 2026-12-04 M7-T3 → M7-T7: `formatOverlay(clip, fields)`는 그대로 남아 있다(내 기록 목록 줄 `HH:mm · 값`과 하루 영상 낭독 레이블 `reelStrings.overlayLabel`이 씀). `captionParts`는 memo·topText를 trim해 비면 null.
- 2026-12-04 M7-T3: 미리보기 글자판이 입력값을 바로 따라가도록 `RecordForm`의 `top`이 `(values) => ReactNode` 함수도 받고 `watch()`로 값을 넘긴다. lint 경고 1건(`react-hooks/incompatible-library`, React Compiler가 이 컴포넌트 메모이즈를 건너뜀)은 import 줄을 고치지 않으려고(#250과 충돌 피함) 둔 것이다. `useWatch`로 바꾸면 없어진다.
- 2026-12-04 plan-cascade(#242): `scripts/lint-rules.test.ts`가 도는 동안 `src/features/zz-lint-*` 임시 파일이 생긴다. 커밋 전에 `git status`에서 확인한다.
- 2026-12-05 plan-cascade(in) → M7-T6: 최신 `records_select`는 `20261123000414_reports.sql:264`(같은 그룹 현재 멤버 `is_group_member(group_of_challenge(challenge_id))` + `not is_blocked_by_me(user_id)` + 본인이 아니면 `not is_hidden_for_me('record', id)`)이고 그 뒤로 바뀌지 않았다(602는 정책 없이 칼럼만). `supabase/migrations/`에는 701까지만 있어 702 번호는 비어 있고 `member_day_clips`라는 이름도 아직 없다. 나간 멤버는 `group_members.left_at`(not null), 참여 취소는 `challenge_participants` 행 삭제(상태 칼럼 없음)다. 기존 조회 함수 `day_reel`·`my_day_clips`의 최신 정의는 `20261123000602_record_memo.sql:16,37`.
- 2026-12-05 plan-cascade(#263): `record-form.tsx`·`memo-editor.tsx`·`CommentSheet.tsx` 등 입력 화면은 `KeyboardAvoidingView behavior="padding"`을 두 플랫폼 모두 쓰고 `scripts/keyboard-avoiding.test.ts`가 이를 검사한다. 새 입력 화면(Task 10 답장 입력)도 같은 방식을 따른다.

- 2026-12-05 plan-cascade(#268) → M7-T2: 앱 설정은 `app.json`이 아니라 `app.config.ts`의 `buildExpoConfig`(테스트 `src/lib/app-config.test.ts`)이고 전체가 `withAndroidFontScale`로 감싸져 MainActivity `android:configChanges`에 `fontScale`을 더한다(`src/lib/android-font-scale.ts`, 기존 값 유지·중복 없음). 앱 전체 `orientation: 'portrait'`는 그대로 두고 촬영 화면만 `expo-screen-orientation`으로 잠근다. `expo-screen-orientation` 설정 플러그인을 넣으면 `plugins` 배열에 더하고, iOS `supportsTablet: true`라 iPad에서 잠금이 먹으려면 플러그인 `requireFullScreen`이 필요할 수 있다(Task 2에서 확인, 바꾸면 PR에 적음). 글꼴 크기 변경 뒤 화면 유지 실제 확인은 #267.
- 2026-12-05 plan-cascade(#263) → M7-T2: 미리보기 입력 화면 `record-form.tsx`·`memo-editor.tsx`는 두 플랫폼 모두 `KeyboardAvoidingView behavior="padding"`이고 `scripts/keyboard-avoiding.test.ts`가 이를 고정한다. Task 2 Step 3에서 미리보기를 세로 16:9로 바꿀 때 이 줄은 유지한다. 로그인한 실기기 확인은 #262.
- 2026-12-05 M7-T2 → M8 쪽지 답장: 촬영 화면은 `RecordCamera`의 `topText?: string`을 받아 위쪽 가운데에 그린다(앞뒤 공백을 지우고 비면 그리지 않음, `camera-controls.tsx`). 아직 넘기는 화면은 없다. 큰 글씨 모드에서 50자 쪽지 글이 가로 높이 안에서 가운데 시각과 겹칠 수 있어 M8에서 실제 길이로 확인한다.
- 2026-12-05 M7-T2 → M7-T11: 실기기에서 볼 것 — 왼쪽·오른쪽 가로로 찍은 영상이 똑바로 저장되는지, 세로로 들고 찍으면 누운 장면이 되는지, 촬영 화면을 닫거나 다 찍은 뒤 미리보기·이전 화면이 바로 세로로 그려지는지(세로 복귀는 언마운트 때 비동기). iOS는 `orientationSource='interface'`가 바르게 저장되는지와 iPad(#269). 플러그인을 더해 dev client를 다시 빌드해야 한다.
- 2026-12-05 M7-T2: 카메라 위 배치는 `src/features/records/camera-controls.tsx`(`CameraControls`, 그리기 전용)다. 버튼은 `iconButton()` 함수로 그려 요소 트리에 `Pressable`이 바로 남는다(렌더 테스트용). 스크린 리더 순서는 닫기 → 시각 → 쪽지 글 → 안내 → 플래시 → 촬영 → 전환. 카메라가 없는 안내 화면은 세로 그대로다.
- 2026-12-05 plan-cascade(#264): Android `AppText`는 문자열 자식의 한글 단어 안에 U+2060(`keepHangulWords`, `src/lib/line-break.ts`)을 넣는다. 촬영 화면 문구를 `getByText`로 찾는 테스트는 기본(iOS) 플랫폼에서 돌거나 이 문자를 고려한다. 글자판(`ClipCaption`)은 RN `Text`라 영향 없음.
- 2026-12-05 M7-T6 → M7-T7: `member_day_clips(p_group_id, p_challenge_id, p_day_key)`는 한 행 = 한 기록이고, 기록 없는 지금 참여자·멤버는 `record_id` null 행 하나다. 이미 REEL-R16 순서(기록 있는 사람을 가장 최근 기록 순으로 위, 없는 사람은 닉네임 순으로 아래, 한 사람 안은 `captured_at` 오름차순)로 정렬해 돌려준다. 앱은 `user_id`로 이어진 행을 칸 하나로 묶으면 된다.
- 2026-12-05 M7-T6 → M7-T7: 보관 기간이 지난 기록도 `video_path` null인 행으로 나오고 순서에 들어간다. `video_expired`·`duration_ms`는 돌려주지 않으므로 `video_path` null을 보고 REEL-R11처럼 건너뛴다. `fields`는 그 기록 챌린지의 입력 항목(`key`·`label`·`kind`·`unit`·`options`, `sort_order` 순) 배열이다.
- 2026-12-05 M7-T6 → M7-T7(보안 검토): 서명 URL은 화면에 보이는 칸만 받고, 서명 URL·`video_path`·`values`를 console·Sentry에 남기지 않는다. 그룹 목록 칸에는 `challenge_title`(기본 제목)만 쓴다. Task 7 review에서 확인한다.
- 2026-12-05 M7-T6 → M7-T12: `src/lib/database.types.ts`의 `member_day_clips` 항목은 손으로 넣었고, 생성기 형식과 달리 반환 칸을 `| null`로 적었다(실제 SQL과 맞음). CLI로 다시 만들면 null 표시가 사라질 수 있다.
- 2026-12-05 plan-cascade(#270) → M7-T8: #270(마이그레이션 702 `member_day_clips`)은 댓글을 참조하지 않는다. 다음 번호 703은 비어 있다. 댓글 분기를 지울 함수의 최신 정의: `report_content`·`is_hidden_for_me`·`reports`/`report_hides`/`hidden_contents` check(`'comment'` 포함)는 `20261123000414_reports.sql:21,57,74,91,186`, `comments_select` 정책 최신은 같은 파일 274, `purge_empty_day_reel`(하루 영상 댓글 지우기, 53)·`delete_record`·`delete_account_data`(댓글 지우기 164·익명화 176)는 `20261123000415_account_deletion.sql:37,67,109`, 댓글 RPC `add_comment`·`delete_comment`는 `20261123000302_reactions_comments.sql:201,269`. "내 숨김 행"은 `report_hides`다. 그 뒤 마이그레이션(416~419, 602, 701, 702)은 댓글을 건드리지 않는다.
- 2026-12-05 M7-T8 → M7-T9·M7-T12: 703 이후 신고·숨김 대상 종류는 `reports` `('record','message','user')`, `report_hides`·`hidden_contents` `('record','message')`다. 최신 `report_content`·`purge_empty_day_reel`·`delete_account_data` 정의는 `20261123000703_drop_comments.sql`이다(다시 고칠 때 여기서 복사). `is_hidden_for_me`·`delete_record`는 그대로 414·415 정의다.
- 2026-12-05 M7-T8 → 이후 DB 테스트: `createTestDb({ stopBefore: '<마이그레이션 번호>' })`로 그 번호 앞에서 멈추고 옛 스키마에 데이터를 넣은 뒤 `applyRemainingMigrations()`로 데이터 마이그레이션을 검사할 수 있다(`supabase/tests/helpers/db.ts`). `npm run test:db`에 경로(`supabase/tests/…`)를 주면 Windows에서 ts-jest가 `expo/tsconfig.base`를 못 찾으니 파일 이름 조각(`-- drop-comments`)으로 거른다.
- 2026-12-05 M7-T8 → M7-T12: `src/lib/database.types.ts`에서 `comments`·`add_comment`·`delete_comment`를 손으로 지웠다. `docs/generated/db-schema.md`는 `npm run gen:db-schema`로 다시 만들었다. `socialKeys.messageBatchAll`은 앱에서 쓰는 곳이 없어졌지만 이름에 댓글 뜻이 없어 남겼다.
- 2026-12-05 M7-T8 → M7-T10: 메시지 반응 시트(`MessageReactionSheet.tsx`)는 댓글 버튼이 빠져 [닫기] 하나만 남았고, 하루 영상 `SocialSection`은 리액션 바만 남았다. 답장(Task 9·10) 진입점을 둘 자리다.
- 2026-12-05 M7-T7 → M7-T10: [답장] 자리는 `MemberDayList`의 `renderReply?: (recordId) => ReactNode` prop이다. 기본은 아무것도 그리지 않는다. 그룹 목록은 `app/group/[id]/index.tsx`의 `ChallengeList`, 챌린지 목록은 `app/challenge/[id]/index.tsx`에서 넘기면 된다. 리액션도 같은 방식(`renderReactions`)으로 화면이 `ReactionBar`를 넘긴다. reel이 social을 직접 가져오면 social→groups의 AsyncStorage 때문에 reel index를 쓰는 테스트가 모두 깨진다.
- 2026-12-05 M7-T7 → M7-T10: 하루 영상 화면은 `start` 쿼리(기록 id)를 받아 `ReelPlayer startId`로 그 클립부터 재생하고, [다시 보기]는 처음부터다. 답장에서 "붙은 기록을 누르면 그 클립부터"(CHAT-R19)도 이 쿼리로 열면 된다. `createPlayerQueue(clips, startId)`.
- 2026-12-05 M7-T7 → M7-T11: 확인할 것 — 멤버 3명 이상 목록 스크롤 중 정지·멈추면 재생(관성 스크롤 판정은 손 뗀 뒤 250ms 타이머 + momentum 이벤트), 동시 재생 3칸, 소리 한 칸, 크게 보기, 그룹 화면 [챌린지] 칸 배치(챌린지 카드 아래 하루 목록). 에뮬레이터는 #257(마이그레이션 702 호스팅 반영) 전이면 목록이 "불러오지 못했어요"다.
- 2026-12-05 M7-T7: 챌린지 상세는 `ScrollView`에서 `MemberDayList`(FlatList) 하나로 바뀌었다. 기존 내용은 `header`, 관리·참여 취소 버튼은 `footer`다. 이 화면에 무엇을 더할 때는 header/footer 안에 넣는다(FlatList 안에 세로 목록을 또 넣지 않는다).
- 2026-12-05 M7-T9 → M7-T10: 답장 칸은 `messages.reply_kind`('message'|'record'), `reply_to_message_id`, `reply_to_record_id`다. 앱은 셋을 insert할 수 있다(컬럼 권한). `chat_messages` view도 704에서 다시 만들어 세 칸을 돌려준다. 원래 것이 지워지면 대상 칸이 null이고 `reply_kind`만 남는다 → "지워진 메시지예요/기록이에요" 판정은 `reply_kind` 있음 + 대상 칸 null로 한다. 대상 칸이 있는데 조회(RLS)로 안 읽히면 "볼 수 없는 …"이다.
- 2026-12-05 M7-T9 → M7-T10: 거부는 모두 `P0001` `invalid_reply_target`(다른 방, 없는 대상, 종류·칸 불일치, 비멤버)이고 저장 뒤 바꾸기는 `P0001` `reply_immutable`, image에 답장 칸은 `23514`. 화면 문구는 `strings.ts`로만 보인다.
- 2026-12-05 M7-T9 → M7-T12: `src/lib/database.types.ts`는 손으로 고쳤다(`messages`·`chat_messages`의 세 칸, `messages` Relationships의 `messages_reply_to_{message,record}_id_fkey`). 생성기는 `chat_messages` 쪽 관계도 만들므로 #257에서 다시 생성하면 차이가 날 수 있다(embed 타입만 영향).
- 2026-12-05 M7-T10 → M7-T11: 에뮬레이터에서 볼 것 — 남의·내 메시지·활동 소식 길게 누르기 메뉴 [답장](내 것·활동 소식은 [답장]·[닫기]만), 입력창 위 붙임·[×], 답장 말풍선 위 미리보기, 붙은 메시지 누르면 먼 과거까지 불러와 스크롤·약 2초 강조(`onScrollToIndexFailed` 처리), 붙은 기록 누르면 하루 영상 그 클립부터, 그룹 화면 [챌린지] 칸·챌린지 상세 목록·하루 영상 화면 [답장] → 그 그룹 채팅 탭에 기록 붙음. 704가 호스팅에 없으면(#257) 답장 보내기가 실패한다.
- 2026-12-05 M7-T10: 답장 상태는 그룹 화면(`app/group/[id]/index.tsx`)이 갖고 `ChatRoom`은 `reply`/`onReplyChange`(제어형)를 받는다. `replyRecord` 쿼리는 `replyTargetFromParam`으로 읽어 채팅 탭을 연다. 챌린지 상세는 `openReplyToRecord(router, groupId, recordId)`, 하루 영상은 `openReplyToChallengeRecord`(챌린지 → `group_id` 조회 뒤 같은 경로)를 쓴다(`@/src/features/chat`).
- 2026-12-05 M7-T10: `ReplyTarget`·`replyColumns`·`replyRefOf`는 `src/features/chat/reply-target.ts`(social을 가져오지 않음)에 있고 `reply.ts`가 다시 내보낸다. sender·queries가 `reply.ts`를 가져오면 social→groups AsyncStorage 때문에 기존 테스트가 깨진다. [답장] 메뉴 문구는 social `strings.ts`(`ContentActionsSheet`가 social에 있음), 붙은 것 문구는 chat `strings.ts`.
- 2026-12-05 M7-T10: 미리보기 조회(`use-reply-lookup.ts`)는 불러온 채팅 행을 먼저 쓰고 없는 id만 묶어 읽는다(메시지 `chat_messages` view, 기록 `records` RLS + `challenges(title)`, 썸네일은 영상이 남은 기록만 서명). 캐시 키 `['chat','reply-messages',groupId,…]`·`['chat','reply-records',…]`. 폴링 없음. 붙은 기록 미리보기는 차단 때 바로 고치지 않고 차단 뮤테이션의 무효화로 다시 읽혀 "볼 수 없는 기록이에요"가 된다.
- 2026-12-05 M7-T10: `ReelPlayer`에 `onClipChange?(recordId)`를 더했다(하루 영상 [답장] 대상 = 지금·마지막으로 재생한 클립, 처음은 `start` 또는 첫 클립).

## 결정 기록
- 2026-12-05 M7-T2(작업자, 계획 결함 범위): `videoRotationFor`(수동 회전값)를 만들지 않고 vision-camera `orientationSource='interface'` + `lockAsync(LANDSCAPE)`(양쪽 가로)로 대신함. 화면이 가로로 잠겨 있어 왼쪽·오른쪽 모두 똑바른 가로로 저장되고, 세로로 들면 화면이 가로 그대로라 장면이 누운 채 저장된다(REC-R21 그대로). 기본값 `device`는 세로로 들면 세로 영상이 된다. 근거: `node_modules/react-native-vision-camera/src/hooks/useCamera.ts`, `src/features/records/camera-orientation.ts`
- 2026-12-05 M7-T2(작업자, 계획 결함 범위): iOS는 `orientation: 'portrait'`를 두고 `['expo-screen-orientation', { initialOrientation: 'PORTRAIT_UP' }]` 플러그인을 더함(기본 세로, 촬영 화면만 JS로 가로). `requireFullScreen`은 바꾸지 않고 후속 #269로 남김.
- 2026-12-03(사람, 설계 대화): 3초 고정·한 번 누르기, 가로(돌려서 찍기, 세로여도 막지 않음), 미리보기 한 화면 유지, 새김 = 시각+메모+입력값, 새김 방법 = 투명 PNG 덮기, 그룹 분할 화면 없음, 멤버별 하루 목록 두 곳(챌린지·그룹), 목록은 소리 없이 동시 재생·소리 아이콘·크게 보기 아이콘, 오래된 기기 따로 확인 안 함, 리액션 그대로, 댓글 없앰, 답장하기.
- 2026-12-04 plan-cascade(#243·#242): Task 1 촬영 문구·색·안내 방식 사실을 알게 된 것에 적음(계획 변경 없음). 근거: `src/features/records/camera.tsx:14,100-105,122-138`, `strings.ts` camera 절
- 2026-12-04 plan-cascade(in): Task 1 Step 4의 vision-camera API를 실제 코드(`useVideoOutput` `targetResolution`·`targetBitRate`)로 고침. 근거: `src/features/records/camera.tsx:100-105`
- 2026-12-04 plan-cascade(in): Task 1 Files에 `build-job.test.ts`·`supabase/tests/records.test.ts`·`docs/generated/*`를 더함(3초 기준으로 바뀌는 기존 테스트). 근거: `build-job.test.ts:30`, `supabase/tests/records.test.ts:135`
- 2026-12-04 plan-cascade(#251): Task 8 Files에 `scripts/record-delete-safety.test.ts`를 더하고, Task 11 Android 빌드법·Task 12 타입 생성 주의를 알게 된 것에 적음. 근거: M6 계획 알게 된 것 2026-12-03 M6-T12, 2026-12-04 M6-T13·T14
- 2026-12-04 plan-cascade(#240·#244·#236): 반영할 변화 없음(메모 게이트·DB 타입 memo는 알게 된 것에만, 멤버 시트·하네스 게이트는 M7과 무관)
- 2026-12-04 plan-cascade(in): 열린 `fix-in:M7` 이슈 없음. HUMAN-GATE 표의 M7 행은 이슈가 없어 그대로
- 2026-12-04 M7-T1(작업자, 계획 결함 범위): 촬영 화면 낡은 문구를 3초 한 번 누르기에 맞춰 최소로 바꿈 — `hint` '한 번 누르면 3초 동안 찍혀요.', `recordingHint` '찍는 중이에요.', `recordButtonLabel` '3초 촬영', `recordButtonHint` '한 번 누르면 3초 동안 찍고 저절로 멈춰요', `tooShort` 지움. 알림 '찍는 중'·'다 찍었어요'·'다시 찍어 주세요'는 수락 기준 문구 그대로. 근거: `src/features/records/strings.ts`
- 2026-12-04 M7-T1(작업자, 계획 결함 범위): Task 4 Step 3 줄 안의 `[HUMAN-GATE: mac]` 표시 때문에 gate-check가 `M7-T4-S3` 행을 요구해 HUMAN-GATE 표에 행을 더하고 게이트 이슈 #258을 만듦(내용은 M7-T4·#254와 같이 Task 11 Step 2에서 확인).
- 2026-12-04 M7-T1: 오류(`error`)일 때도 실패 문구('촬영하지 못했어요. 다시 찍어 주세요.')를 스크린 리더로 읽어 준다(REC-R2 "카메라 오류면 다시 찍어 주세요").
- 2026-12-04 plan-cascade(#221·#228): Task 3 Files에 `record-preview.tsx`·`reel/index.ts`·`reel/strings.ts`·`my-records/view.ts`와 Step 5를 더함(`formatOverlay`를 내 기록 목록도 씀). 근거: `src/features/my-records/view.ts:4,52,68,166`, `src/features/records/record-preview.tsx`.
- 2026-12-04 plan-cascade(#228): Task 8 Files에 `scripts/record-delete-safety.test.ts`와 Step 5를 더함. 근거: 그 파일 55·59줄.
- 2026-12-04 plan-cascade(#242·#229): Global Constraints에 화면 hex·안내 팝업 lint와 `cameraColors` 줄을 더함. 근거: `eslint.config.js`, `src/lib/theme/colors.ts:98`.
- 2026-12-04 plan-cascade(#251·#240): 앞 단계에서 받는 것에 M6 미완료(게이트 #210)와 손으로 더한 `memo` 타입을 적음. 근거: M6 계획 HUMAN-GATE 표·알게 된 것.
- 2026-12-04 M7-T3(재검증): 보안 테스트 두 개(`REEL-R4: 개인 제목·사람 이름은 받지도 넣지도 않음`, `REEL-R4: 글자판을 만들고 그리는 동안 입력값을 로그에 남기지 않음`)를 `components/clip-caption.test.tsx`에서 `src/features/reel/caption-security.test.ts`로 옮김. 조정자 재검증이 `components/`의 테스트 이름을 찾지 못해서다(#261).
- 2026-12-04(조정자, M7-T3): `record-form.tsx`는 #250 작업자도 고칠 수 있지만 값 알림만 더하고 키보드 줄은 건드리지 않는다(A안). 나중에 머지되는 쪽이 충돌을 푼다.
- 2026-12-04 M7-T3: 글자판 글자 크기는 칸 높이 비율(시각 0.16, 메모 0.07, 입력값 0.06)로 고정하고 각 줄 뒤에 `cameraColors.scrim` 바탕을 둔다. 새 토큰(`captionShadow`)은 만들지 않아 `MOBILE-DESIGN.md`는 바꾸지 않았다.
- 2026-12-04 M7-T3(계획 결함): Task 4 Step 3 문장 속 게이트 표시를 gate-check가 따로 된 게이트(M7-T4-S3)로 읽는데 표에 행이 없어 실패했다. 표시는 지울 수 없어 `## HUMAN-GATE 상태` 표에 `M7-T4-S3` 행을 더함(Task 11 Step 2 Mac 빌드에서 함께 확인).
- 2026-12-04 plan-cascade(in): 열린 `fix-in:M7` 이슈 없음. HUMAN-GATE 표에 닫힌 이슈 없음(이슈 칸 비어 있음). #226·#227·#229·#230·#232·#236·#243·#244는 이 계획 이름·Files에 영향 없음.
- 2026-12-05 plan-cascade(#268): Task 2 Files에 `app.config.ts`·`src/lib/app-config.test.ts`(화면 잠금 설정 플러그인을 넣을 때)를 더하고 설정 구조를 알게 된 것에 적음. 근거: `app.config.ts:14-25,72`, `src/lib/android-font-scale.ts:3,20`
- 2026-12-05 plan-cascade(#263·#264): 미리보기 키보드 줄 고정 검사와 Android 한글 줄바꿈 문자를 알게 된 것에 적음(계획 변경 없음). 근거: `src/features/records/record-form.tsx:54`, `scripts/keyboard-avoiding.test.ts`, `components/ui.tsx:119`
- 2026-12-05 plan-cascade(#259·#260): 계획 대비 달라진 점은 이미 이 계획의 진행·알게 된 것·결정 기록에 들어 있어 더 반영할 것 없음
- 2026-12-05 plan-cascade(#265·#266): 반영할 변화 없음(차단 목록 닫기 레이블·캘린더 기록 수·스위치 행, M7 이름·Files와 겹치지 않음. `my-records/view.ts`의 `formatOverlay`는 그대로)
- 2026-12-05 plan-cascade(in): 열린 `fix-in:M7` 이슈 없음. HUMAN-GATE 표의 게이트 이슈 #254~#258은 모두 열려 있어 그대로
- 2026-12-05 plan-cascade(#263): Task 8 Files에 `scripts/keyboard-avoiding.test.ts`를 더하고 Step 6을 붙임(지울 `CommentSheet.tsx`가 검사 대상 목록에 있음). 근거: `scripts/keyboard-avoiding.test.ts:42`
- 2026-12-05 plan-cascade(#259·#260): 두 PR은 작업자가 이 계획에 직접 반영함(Task 1·3 진행·알게 된 것·결정 기록). 추가로 바꿀 것 없음.
- 2026-12-05 plan-cascade(#264·#265·#266·#268): 반영할 변화 없음(줄바꿈·낭독 레이블·터치 영역·글꼴 크기 수정, 이 계획 이름·Files·마이그레이션과 겹치지 않음).
- 2026-12-05 plan-cascade(in): 열린 `fix-in:M7` 이슈 없음. HUMAN-GATE 표의 게이트 이슈(#254~#258)는 모두 열려 있어 그대로. Task 6 마이그레이션 번호 702·이름·`records_select` 기대는 그대로 맞음.

- 2026-12-05 M7-T6(작업자, 계획 결함 범위): `left`는 그룹 범위면 "지금 그룹 멤버가 아님", 챌린지 범위면 "지금 그룹 멤버인 그 챌린지 참여자가 아님"(참여 취소·나감)으로 정함. 차단한 사람은 기록 없음 행으로도 내지 않음(REEL-R16 "차단한 사람을 빼고"). `display_name`은 `public_profiles.nickname`(없으면 null, 새 문구 없음).
- 2026-12-05 plan-cascade(#270): Task 8 Files에 `MessageReactionSheet.tsx`·`supabase/functions/_shared/operator-notice{,.test}.ts`·기존 댓글 단언이 있는 DB 테스트 4개를 더하고, 있지도 않은 "계정 삭제 Edge Function(댓글 익명화 줄)"을 빼고 Step 7을 붙임(익명화는 SQL `delete_account_data`). 근거: `grep -rli comment src supabase`, `supabase/functions/_shared/operator-notice.ts:10`, `20261123000415_account_deletion.sql:176`
- 2026-12-05 plan-cascade(in): 열린 `fix-in:M7` 이슈 없음. HUMAN-GATE 표의 게이트 이슈(#254~#258)는 모두 열려 있어 그대로.
- 2026-12-05 M7-T8(작업자, 계획 Step 3 범위): 화면 문구 두 곳에서 사실과 맞지 않게 된 "댓글"만 지웠다(새 말을 더하지 않음). `src/features/auth/strings.ts:122` "채팅 메시지와 댓글(…)" → "채팅 메시지(…)", `src/features/social/block/strings.ts:9` "기록, 하루 영상, 댓글이" → "기록, 하루 영상이". `requirements.md:99`의 옛 결정 기록 "메시지·댓글"은 기록이라 그대로 둠.
- 2026-12-05 M7-T8(작업자, 계획 결함 범위): 댓글이 빠진 `supabase/tests/reactions-comments.test.ts`를 `reactions.test.ts`로 이름을 바꿨다. 댓글로 대상 검사(`invalid_target`)를 하던 단언은 같은 대상의 `toggle_reaction`으로 바꿔 검사를 유지했다. `view.ts`는 댓글 함수만 있어 지우고, 그 안 `isCurrentMember` 테스트는 `membership.test.ts`로 옮겼다.
- 2026-12-05 plan-cascade(#270): Task 7 Interfaces를 실제 코드에 맞춤 — `ReactionChip`(social index에서 안 내보냄) 대신 `ReactionBar`(record 대상)를 쓰고, `member_day_clips` 반환 칸·이미 정렬된 순서를 그대로 묶는다고 적고, 날짜 경계 도구(`@/src/lib/day-key`)를 적음. 근거: `src/features/social/index.ts:9`, `supabase/migrations/20261123000702_member_day_clips.sql:12`, `src/lib/day-key/index.ts:16,20,30`. `ReelPlayer.tsx`에는 아직 시작 클립 인자가 없음(Task 7 Files 그대로).
- 2026-12-05 plan-cascade(in): 열린 `fix-in:M7` 이슈 없음. HUMAN-GATE 표 게이트 이슈(#254~#258) 모두 열려 있어 그대로.
- 2026-12-05(조정자, M7-T7): Task 7 Step 3 캡처와 Step 4 에뮬레이터 확인은 M7-T11 Step 1로 넘김(A안). 이유: 목록이 읽는 `member_day_clips`가 호스팅 DB에 없고(#257) 에뮬레이터에서 영상이 검게 나옴. Step 3·4는 체크하지 않음.
- 2026-12-05 M7-T7(작업자, 계획 범위 안 화면 배치): 그룹 화면은 새 구분 탭을 더하지 않고 [챌린지] 칸의 챌린지 카드 아래에 그룹 하루 목록을 이어 붙임(원칙 16, 새 문구 없음). 날짜 제목은 "오늘"/`monthDay`.
- 2026-12-05 M7-T7(작업자): 칸은 화면에 다 보이는 동안 클립을 끝까지 재생하면 처음부터 다시 돈다("다 보이는 동안 자동 재생" REEL-R16을 그대로 읽음). 재생할 수 있는 클립이 없으면 안내 뒤 멈춤. 스크롤로 멈췄다가 다시 재생하면 보던 클립부터.
- 2026-12-05 M7-T7(리뷰 반영): 목록은 화면 포커스가 돌아올 때 다시 읽고(기록·삭제·신고 뒤), 만료(50분 지난) 서명 URL은 재생 실패 때 칸 단위로 다시 받는다(REEL-R13).
- 2026-12-05 M7-T7(작업자, 조정자 지시 반영): 위 "Step 3·4는 체크하지 않음"을 바꿔, 계획 형식(M6 계획의 "캡처는 M6-T13 Step 2로 넘김" 선례)대로 Step 3·4를 체크하고 줄 끝에 넘긴 곳을 적음. 넘긴 확인은 M7-T11 Step 1 줄에 이미 들어 있어 plan-status에서 Task 7은 완료, Task 11에서 확인한다.
- 2026-12-05 plan-cascade(#272·#274): Task 10에 넘길 사실(`MemberDayList`의 `renderReply` prop, 하루 영상 `start` 쿼리)은 작업자가 알게 된 것에 이미 적음. Task 10 Files의 `src/features/reel/member-day/MemberDayList.tsx`·`app/challenge/[id]/reel/[userId]/[day].tsx` 경로가 실제 코드와 맞음. 추가로 바꿀 것 없음.
- 2026-12-05 plan-cascade(#273): Task 9에 Step 4를 붙임(답장 칸 바꾸기 막기가 계정 삭제의 `messages` 갱신과 FK `on delete set null`을 막지 않게). 다음 마이그레이션 번호 704가 비어 있음을 확인. 근거: `supabase/migrations/20261123000703_drop_comments.sql:167,188`, `ls supabase/migrations`
- 2026-12-05 plan-cascade(in): 열린 `fix-in:M7` 이슈 없음. HUMAN-GATE 표 게이트 이슈(#254~#258) 모두 열려 있어 그대로.
- 2026-12-05 M7-T9(작업자, 계획 결함 범위): Files에 없던 `chat_messages` view 재생성을 704에 넣었다. view가 `m.*`로 만든 때의 칼럼에 고정돼 새 칸이 빠지기 때문이다(0416 주석 "열을 더하지 않으므로 view는 다시 만들지 않는다"와 같은 규칙). 정의는 0415와 같다.
- 2026-12-05 M7-T9(작업자, 계획 결함 범위): 테스트 `CHAT-R19: 답장 칸은 저장 뒤 바꿀 수 없음`에서 사용자 UPDATE는 오류가 아니라 0행이다(messages에 update 정책이 없어 RLS가 거름). 사용자 쪽은 0행, 서버(슈퍼유저) 쪽은 `P0001`로 단언했다.
- 2026-12-05 M7-T9(작업자): 글 메시지가 아닌 답장은 트리거가 넘기고 check(`23514`)가 거부한다. 멤버 확인보다 앞이라 서버가 넣는 system 메시지도 `23514`로 거부된다.
- 2026-12-05 plan-cascade(#275): Task 10 Files Modify에 `src/features/chat/{queries.ts,message-cache.ts,sender.ts,social-actions.ts,ChatRoom.tsx}`를 더함(답장 칸을 실제로 읽고 쓰는 곳이 빠져 있었음). 근거: `queries.ts:15,19,98-102`(`MESSAGE_COLUMNS`·`CHAT_VIEW_COLUMNS`·`sendMessage` insert), `message-cache.ts:5`(`ChatMessage` 타입), `sender.ts:18,35,48`(보내기·다시 보내기 payload), `social-actions.ts`(스크린 리더 동작), `ChatRoom.tsx:38,100`(Composer·sender 연결). 704 칼럼·view·`database.types.ts`는 T9 알게 된 것과 코드가 맞음.
- 2026-12-05 M7-T10(작업자, 스펙 읽기): 하루 영상 화면 [답장]은 지금 재생 중인(마지막으로 재생한) 클립에 단다(REEL-R16 "지금 재생 중인 클립"과 같은 읽기). 내 하루 영상에도 보인다(스펙이 막지 않음).
- 2026-12-05 M7-T10(작업자, 스펙 읽기): 길게 누르기 메뉴를 내 메시지·활동 소식에도 열고 [답장]만 보인다(CHAT-R19 "메시지(글, 사진, 활동 소식 등)"). 신고·차단은 지금처럼 남의 메시지만.
- 2026-12-05 M7-T10(리뷰 반영): 붙은 메시지 위치 찾기는 상한 없이 이전 대화가 끝날 때까지 불러오고, 끝까지 없으면 문구 없이 이동하지 않는다(스펙에 없는 "찾지 못했어요" 문구를 넣지 않음).
- 2026-12-05 M7-T10(작업자, 표시 방식): 미리보기 상태에 `loading`·`failed`(불러오지 못함, strings 문장)를 더했고 둘 다 누를 수 없다. 메시지 한 줄은 40자에서 "…"로 줄이고(큰 글씨에서 잘리지 않게), 기록 촬영 시각은 `12월 3일 오후 3:20` 꼴(KST). 새 문구는 `답장`, `이 메시지에 답장하기` 등 레이블뿐이고 스펙 고정 문구는 그대로 썼다.
- 2026-12-05 M7-T10(작업자): Task 10 Step 3의 에뮬레이터 확인·캡처는 M7-T11 Step 1("답장 전체 캡처")로 넘기고 Step 3을 체크함(M7-T7 선례). 이유: 호스팅 DB에 704가 없어(#257) 에뮬레이터에서 답장 보내기가 실패한다.

- 2026-12-06(조정자 결정 2026-12-05, M7-T2): Task 2 Step 4의 에뮬레이터 회전·세로 복귀 확인과 캡처는 M7-T11 Step 1로 넘기고 Step 4를 체크함(M7-T7과 같은 방식). M7-T11 Step 1 줄에 "촬영 화면 회전·세로 복귀 캡처(Task 2 Step 4에서 넘어옴)"를 더함. 실기기 회전 확인은 M7-T11 Step 3(#256).

## 막힌 것 / 물을 것
- #253
- #269(iPad 분할 화면 가로 잠금)
- #252(M8 후속, 쪽지 글 새김 범위).
