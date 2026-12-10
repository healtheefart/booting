# M10: 브랜드 리디자인 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**단계:** M10
**상태:** 진행 전
**Depends on:** 없음
**앞 계획 반영:** #316(2026-12-09), #320(2026-12-09), #323(2026-12-09)

**Goal:** 로고(파랑·코랄 친구, 노란 반짝임, 남색 글자)에 맞는 색·글꼴(Wanted Sans)·모서리·여백·움직임으로 앱 전체 화면을 다시 만들고, 채팅을 DM형으로 바꿔 말풍선을 끌어 답장할 수 있게 하고, 로고를 앱 아이콘·스플래시·로그인·온보딩에 넣는다.

**Architecture:** M6 구조(`src/lib/theme/` 토큰 → `components/` 공용 조각 → 화면)를 그대로 쓴다. Task 1이 토큰 값과 글꼴을 바꾸면 앱 전체가 새 색·글꼴로 보이고, Task 2가 공용 조각(떠 있는 탭, 동그라미 버튼 머리, 틴트 면, 움직임 도우미)을 만들고, Task 3~8이 화면 묶음마다 배치를 다시 짠다. 화면이 보여 주는 정보·문구·흐름·내비게이션은 바꾸지 않는다. 새 동작은 끌어서 답장 하나다.

**Tech Stack:** Expo(React Native, TypeScript) + `StyleSheet`, Expo Router, `expo-font`(앱 시작 때 불러오기), React Native `Animated`·`PanResponder`·`AccessibilityInfo`, Ionicons(`components/icon.tsx`), Jest(jest-expo), mobile-taste-skill(`mobile-redesign-screen`, `mobile-design-review`), Android 에뮬레이터 `booting_api36`.

**Spec:** `docs/superpowers/specs/2026-12-09-brand-redesign-design.md`(승인 2026-12-09). 시안: `docs/design-docs/brand-redesign/mockup-1-look.html`(톤·여백·움직임), `mockup-2-fonts-chat.html`(글꼴 비교, DM형 채팅). 함께 읽을 것: `MOBILE-DESIGN.md`, `docs/design-docs/decisions/ADR-0031-design-system.md`, `docs/QUALITY.md` 3장, `docs/design-docs/core-beliefs.md` 4·5·16, `docs/product/glossary.md`, `docs/specs/03-chat/requirements.md` CHAT-R9·R19, `docs/specs/11-challenge-tab/requirements.md`.

## Global Constraints
- **두 중심(M6 그대로):** 쌓인 기록이 숫자보다 먼저 보인다. 앱을 열면 기록 버튼이 가장 먼저 보이고, 기록 시작까지 2번 이내로 누른다.
- **바꾸지 않는 것:** 하단 탭 3개(챌린지 · 그룹 · 내 기록)와 순서·라우트 이름, 화면 깊이 3단계, 화면 문구(`strings.ts`·`errors.ts`), 흐름 단계, 저장하는 값, 기록 제한·3초 규칙·day_key·권한·DB. 화면이 지금 보여 주는 정보는 빼지 않고, 없는 정보는 더하지 않는다(시안의 "오늘 기록 2/3개" 요약 면과 [이번 주·이번 달·전체] 그래프는 만들지 않는다).
- **새 문구가 꼭 필요하면**(예: 끌어서 답장 접근성 안내, 로고 이미지 레이블 "부팅") 문구 표 말투(ADR-0037: 쉬운 말, "~해요", 인사말·느낌표·em dash 없음)로 `strings.ts`에 두고 PR 본문 `## 새 문구` 목록에 적는다. 기존 문구를 바꾸는 것은 결정 요청이다.
- **색(시작 값, 대비는 테스트로 확정):** `background #F5F4F0`, `surface #FFFFFF`, `surfaceMuted #EFEEEA`, `text #192C48`, `accent #192C48`, `onAccent #FFFFFF`, `brand #2F6FED`, `onBrand #FFFFFF`, `fill #2F6FED`, `track #E7E5DF`, `record #F0603F`(촬영 셔터 전용), `sparkle #FFC72C`(글자에 쓰지 않음), 틴트 `tintBlue #DCE6FC`·`tintCoral #FFDCD2`·`tintSun #FFEDB8`. `danger`·`onDanger`·`success`·`kakao`·`kakaoText`·`cameraColors`는 지금 값 유지. 4.5:1을 못 넘으면 같은 색상에서 명도만 바꾼다.
- **글꼴:** Wanted Sans(OFL) Regular·SemiBold·Bold 세 파일만. 이모지는 지금처럼 `NotoColorEmoji`. 새 네이티브 모듈·네이티브 다시 빌드가 필요한 설정을 더하지 않는다(글꼴은 `expo-font` 런타임 불러오기, `app.config.ts`의 `expo-font` 플러그인 목록에 넣지 않음).
- **모서리:** 큰 면 32, 카드 28, 안쪽 조각 20, 버튼·칩·입력은 알약(반지름 = 높이/2). **여백:** 화면 옆 24, 카드 사이 8 또는 12, 묶음 사이 28, 카드 안 16~24. 모든 간격은 4의 배수.
- **글씨 단계:** `display` 34/42 700(자간 -2%), `title` 24/32 700, `heading` 18/24 700, `body` 17/25 400, `label` 16/22 600, `caption` 14/20 500. 큰 글씨 모드 1.3배, OS 배율과 곱한 최종 2.0배 상한은 그대로(`scaledTextStyle`).
- **움직임:** 튀어 오르는 곡선 `cubic-bezier(.32,1.28,.52,1)`, 눌림 0.97배, 나타남은 투명도 + 아래 8pt에서 올라옴(차례 지연 80ms). OS '동작 줄이기'가 켜져 있으면 모두 즉시 바뀐다(`useReduceMotion`).
- **하단 탭:** 떠 있는 알약(옆 여백 20~24, 반지름 = 높이/2). 3개 탭 모두 아이콘 + 글자, 고른 탭은 `accent` 면에 `onAccent` 글자.
- **챌린지 카드 기록 버튼:** 글자 있는 알약 버튼(`accent`, 카메라 아이콘 + 지금 문구). 코랄 동그라미·체크 "완료" 모양은 만들지 않는다. 기록 제한 비활성 + 이유 글(CTAB-R4) 유지. `record` 색은 촬영 화면 셔터에만.
- **로고:** 앱 아이콘·Android 적응형 아이콘·스플래시·favicon·`web/` 심볼은 `assets/brand/booting-symbol-v1.png`에서, 로그인·온보딩은 `assets/brand/booting-logo-v1.png`에서 만든다. 그림을 다시 그리지 않는다. 앱 안 화면 머리에는 넣지 않는다.
- **다른 앱 디자인 가져오지 않기(core-beliefs 5):** 인스타그램·참고 디자인의 그라데이션 말풍선, 아이콘, 이름, 고유 글꼴(Gabarito)을 쓰지 않는다. 인스타그램 화면 이미지는 저장소에 넣지 않고 출처 링크만 적는다.
- **TDD:** `src/`의 로직은 테스트 먼저. `app/`·`components/`는 TDD 예외지만 기존 테스트는 계속 통과해야 하고 지우거나 약하게 만들지 않는다.

## Review Focus
1. **글꼴을 불러오지 못하면(파일 손상, 불러오기 오류) 앱이 첫 화면에서 멈춘다.** 사용자는 시스템 글꼴로라도 앱이 열리기를 기대한다 → Task 1 `M10: 글꼴 불러오기가 실패해도 fontsReady는 true`.
2. **Android에서 글꼴 이름과 `fontWeight`가 겹쳐 가짜 굵게가 되거나 기본 글꼴로 떨어진다.** `weight="bold"`로 그린 옛 화면도 브랜드 Bold로 보여야 한다 → Task 1 `M10: resolveFont는 굵기를 글꼴 이름으로 바꾸고 fontWeight는 normal`.
3. **세로로 스크롤하다 손가락이 비스듬히 움직이면 답장이 붙어 버린다.** 스크롤은 스크롤로만 동작해야 한다 → Task 6 `CHAT-R19: 세로 움직임이 큰 끌기는 답장 끌기로 보지 않음`.
4. **보내는 중·보내지 못한 메시지나 차단해서 접힌 메시지를 끌어 답장이 붙는다.** 길게 누르기 메뉴에서 [답장]이 안 나오는 메시지는 끌어도 안 붙어야 한다 → Task 6 `CHAT-R19: 길게 누르기 [답장]이 없는 메시지는 끌어도 답장이 붙지 않음`.
5. **큰 글씨 모드 + OS 최대 글꼴에서 떠 있는 탭 바·알약 버튼·말풍선 묶음이 잘리거나 겹친다** → Task 2 `M10: 떠 있는 탭 바 높이는 라벨 최종 크기를 담는다`, Task 9 큰 글씨 캡처.

## 사람이 먼저 준비할 것
- [ ] Android 에뮬레이터 `booting_api36`과 dev client 빌드(전후 캡처, Task 9)
- [ ] 채팅 수락 기준 PR 머지 또는 `pr-review` 승인(Task 5)
- [ ] Mac·실기기 확인(Task 10, 기존 실기기 게이트 묶음과 합침). 앱 아이콘·스플래시는 새 네이티브 빌드부터 보인다

## 파일 구조
```
src/lib/theme/
  colors.ts      ColorRoles에 brand·onBrand·sparkle·tintBlue·tintCoral·tintSun 추가, 값 교체, textPairs 추가
  typography.ts  typeScale 교체, textVariantStyle이 fontFamily를 돌려줌
  fonts.ts(새)   BRAND_FONT, brandFontAssets, resolveFont, fontsReady
  spacing.ts     space.screen 24, radius에 card·panel 추가
  motion.ts(새)  motion 토큰, motionDuration
  index.ts       다시 내보내기
assets/fonts/WantedSans-{Regular,SemiBold,Bold}.ttf, WantedSans-OFL.txt, README.txt
components/ui.tsx            AppText 글꼴, AppButton 알약, 새 조각(CircleButton, TintPanel, Card, ScreenHeader, SegmentedControl)
components/motion.tsx(새)    PressScale, FadeInUp(동작 줄이기 처리)
app/(tabs)/_layout.tsx       떠 있는 탭 바
src/features/chat/bubble-run.ts(새), swipe-reply.ts(새)  DM 묶음·끌어서 답장 판정
docs/design-docs/brand-redesign/chat-dm-research.md(새)  인스타그램 DM 조사
docs/design-docs/decisions/ADR-00NN-design-system-v2.md(새)
assets/brand/app-icon.png, adaptive-foreground.png, adaptive-monochrome.png, splash.png, favicon.png(새, 심볼에서 만듦)
```

---

### Task 1: 토큰·글꼴·ADR

**Depends on:** 없음

**Files:**
- Create: `src/lib/theme/fonts.ts`, `src/lib/theme/fonts.test.ts`, `src/lib/theme/motion.ts`, `src/lib/theme/motion.test.ts`, `assets/fonts/WantedSans-Regular.ttf`, `assets/fonts/WantedSans-SemiBold.ttf`, `assets/fonts/WantedSans-Bold.ttf`, `assets/fonts/WantedSans-OFL.txt`, `docs/design-docs/decisions/ADR-00NN-design-system-v2.md`(그때 다음 빈 번호)
- Modify: `src/lib/theme/{colors,typography,spacing,index}.ts`와 각 `*.test.ts`, `components/ui.tsx`(`AppText`·`colors` 옛 키), `app/_layout.tsx`(글꼴 불러오기), `assets/fonts/README.txt`, `MOBILE-DESIGN.md`, `docs/design-docs/decisions/ADR-0031-design-system.md`(상태에 "일부 대체됨: ADR-00NN"), `docs/design-docs/decisions/README.md`

**Interfaces:**
- Consumes: `scaledTextStyle(size, scale)`(`src/lib/font-scale.ts`), 지금 `ColorRoles`·`lightColors`·`textPairs`·`typeScale`·`textVariantStyle`·`space`·`radius`·`control`·`shadow`
- Produces:
  - `ColorRoles`에 `brand`, `onBrand`, `sparkle`, `tintBlue`, `tintCoral`, `tintSun` 추가(기존 역할은 빼지 않음. `accentSoft`는 `tintBlue`와 같은 값)
  - `BRAND_FONT = { regular: 'WantedSans-Regular', semibold: 'WantedSans-SemiBold', bold: 'WantedSans-Bold' } as const`
  - `brandFontAssets: Record<string, number>` — `useFonts`에 넘길 `{ [BRAND_FONT.regular]: require(...ttf), ... }`
  - `resolveFont(weight: '400' | '500' | '600' | '700' | 'normal' | 'bold'): { fontFamily: string; fontWeight: 'normal' }` — 400·500·normal → regular, 600 → semibold, 700·bold → bold
  - `fontsReady(loaded: boolean, error: Error | null): boolean` — 불러왔거나 오류면 true(오류면 시스템 글꼴로 계속)
  - `textVariantStyle(variant, scale)`의 반환에 `fontFamily: string` 추가, `fontWeight`는 `'normal'`
  - `space.screen = 24`, `radius = { sm: 8, md: 12, lg: 20, card: 28, panel: 32, pill: 999 }`(옛 키 유지)
  - `motion = { pressScale: 0.97, pressMs: 180, springMs: 500, appearOffset: 8, appearMs: 300, staggerMs: 80, overshoot: [0.32, 1.28, 0.52, 1] } as const`, `motionDuration(ms: number, reduceMotion: boolean): number`

- [x] **Step 1: 실패 테스트**
  - `colors.test.ts`: 기존 `QUALITY: textPairs의 모든 글자·배경 조합은 대비 4.5:1 이상` 유지 + `textPairs`에 `['onBrand','brand']`, `['text','tintBlue']`, `['text','tintCoral']`, `['text','tintSun']`, `['textMuted','surface']`, `['textMuted','background']`, `['onAccent','accent']`가 있음. `M10: 로고 색 - text와 accent는 #192C48, brand는 #2F6FED`(명도 조정 시 이 단언과 ADR을 같이 고친다), `QUALITY: 그래픽 색 fill·record·brand는 background·surface 대비 3:1 이상`, `M10: sparkle은 textPairs에 글자로 들어가지 않음`
  - `typography.test.ts`: 기존 `SOC-R8: ...2.0/배율` 유지, `M10: typeScale - display 34/42 700, title 24/32 700, heading 18/24 700, body 17/25 400, label 16/22 600, caption 14/20 500`, `M10: textVariantStyle은 굵기에 맞는 브랜드 글꼴 이름을 돌려주고 fontWeight는 normal`
  - `fonts.test.ts`: `M10: resolveFont는 굵기를 글꼴 이름으로 바꾸고 fontWeight는 normal`(400·500·normal→Regular, 600→SemiBold, 700·bold→Bold), `M10: 글꼴 불러오기가 실패해도 fontsReady는 true`, `M10: 불러오는 중이면 fontsReady는 false`, `M10: brandFontAssets 키는 BRAND_FONT 값 세 개`
  - `spacing.test.ts`: 기존 4의 배수·44pt 유지, `M10: space.screen 24, radius.panel 32·card 28·lg 20`
  - `motion.test.ts`: `M10: 동작 줄이기면 motionDuration은 0, 아니면 그대로`, `M10: motion 간격 값은 0보다 큼`
- [x] **Step 2: 실패 확인** `npx jest src/lib/theme` → 새 단언 FAIL
- [x] **Step 3: 구현.** 글꼴 파일은 Wanted Sans 공식 저장소(github.com/wanteddev/wanted-sans) 릴리스의 정적 TTF에서 세 굵기만 가져오고 OFL 원문을 `WantedSans-OFL.txt`로 둔다. `README.txt`에 출처·버전·라이선스를 적는다.
- [x] **Step 4: 통과 확인** `npx jest src/lib/theme src/lib/font-scale` PASS, 새 파일 줄 커버리지 100%
- [x] **Step 5: 연결.** `AppText`는 `variant`든 `size`·`weight`든 `resolveFont`로 `fontFamily`를 정하고 `fontWeight`는 `'normal'`로 둔다. `app/_layout.tsx`는 `useFonts(brandFontAssets)`의 `fontsReady(...)`가 false인 동안 지금 시작 화면(로딩)을 유지한다. `colors`의 옛 키는 새 값에서 채운다. 하단 탭 라벨·`TextInput`이 `AppText`를 거치지 않는 곳은 `resolveFont`를 직접 쓴다(`grep -rn "fontWeight" app components src --include=*.tsx`로 찾음). `ClipCaption`은 Task 4에서 바꾼다.
- [x] **Step 6: 문서.** `MOBILE-DESIGN.md` 1장 분위기("로고 색: 따뜻한 밝은 바탕 위 남색 잉크와 파랑, 코랄은 촬영만"), 3장 토큰 위치(`fonts.ts`, `motion.ts`), 5장 색 표, 7장 글꼴(Wanted Sans, 이유: 사용자 선택, 둥근 로고 글자와 어울리는 기하형, 숫자가 또렷함), 반목표에 "참고 디자인·인스타그램 베끼기"를 더한다. ADR(디자인 시스템 v2: 로고 색, Wanted Sans 런타임 불러오기, 모서리·여백, 움직임, 끌어서 답장은 별도 기준)을 쓰고 ADR-0031에 "일부 대체됨"을 단다.
- [x] **Step 7: 확인** `npm run typecheck`, `npm run lint`, `npx jest scripts/text-input-font-cap.test.ts`, `npm run verify -- --fast`
- [x] **Step 8: 커밋** `feat(theme): 로고 색·Wanted Sans·모서리·여백·움직임 토큰` 뒤 `docs(m10): 디자인 시스템 v2 ADR과 MOBILE-DESIGN.md`

**확인 항목:** 이 Task만 머지해도 모든 화면이 새 색·글꼴로 보인다 · 대비·2.0배 상한 테스트 통과 · 네이티브 설정 변경 없음 · 문구 변경 없음.

### Task 2: 공용 조각과 떠 있는 하단 탭

**Depends on:** M10-T1

**Files:**
- Create: `components/motion.tsx`, `src/lib/tab-bar-height.ts`, `src/lib/tab-bar-height.test.ts`
- Modify: `components/ui.tsx`, `components/state.tsx`, `components/back-button.tsx`, `components/fill-bar.tsx`, `components/avatar.tsx`, `app/(tabs)/_layout.tsx`

**Interfaces:**
- Consumes: Task 1 토큰, `useReduceMotion`, `Icon`
- Produces:
  - `PressScale({ children, disabled?, style? })`, `FadeInUp({ index?: number; children })`(`index × motion.staggerMs` 지연) — 동작 줄이기면 움직이지 않음
  - `AppButton`: 기존 `variant`·`icon`·`size` 유지, 모양은 알약(`radius.pill`), 눌림은 `PressScale`
  - `CircleButton({ icon: IconName; accessibilityLabel: string; onPress; tone?: 'surface' | 'accent' })` — 44pt 동그라미. `BackButton`은 이것을 쓴다(이름·prop 그대로)
  - `Card({ children, onPress?, accessibilityLabel? })` — `surface`, `radius.card`, 안쪽 16~24
  - `TintPanel({ tone: 'blue' | 'coral' | 'sun'; children })` — `radius.panel`, 안쪽 24
  - `ScreenHeader({ title?: string; large?: boolean; left?: ReactNode; right?: ReactNode })` — `large`면 `display` 제목
  - `SegmentedControl({ options: { key: string; label: string }[]; value: string; onChange(key: string): void; accessibilityLabel: string })` — 고른 칸 표시가 미끄러짐. 이번 범위에서는 지금 화면에 이미 있는 고르기(예: 내 기록 목록/캘린더 전환이 있다면)에만 쓴다
  - `tabBarHeight({ labelPx: number; iconSize: number; bottomInset: number }): number`(`src/lib/tab-bar-height.ts`)

- [x] **Step 1: 실패 테스트** `tab-bar-height.test.ts`: `M10: 떠 있는 탭 바 높이는 라벨 최종 크기를 담는다`(labelPx 15·30에서 높이 ≥ 아이콘 + 라벨 × 1.4 + 위아래 여백), `QUALITY: 탭 바 높이는 터치 44pt 이상`, `M10: 아래 안전 영역만큼 띄운다`
- [x] **Step 2: 실패 확인** `npx jest src/lib/tab-bar-height` FAIL
- [x] **Step 3: 구현** 위 조각과 `tabBarHeight`. 하단 탭은 `tabBarStyle`을 화면 위에 뜬 알약으로(배경 `surface`, 옅은 그림자, 옆 여백 `space.lg`~`space.xl`), 3개 탭 모두 아이콘 + 라벨, 고른 탭 `accent` 면. 탭 화면 목록 아래 여백이 떠 있는 탭에 가려지지 않게 `useBottomTabBarHeight`(또는 같은 값)를 목록 `contentContainerStyle`에 더하는 방법을 조각으로 둔다.
- [x] **Step 4: 통과 확인** `npx jest src/lib/tab-bar-height` PASS
- [x] **Step 5: 점검** `npm run lint`, `npm run typecheck`, 기존 `components/*.test.tsx` 통과, mobile-taste pre-flight(인사말·느낌표·em dash·이모지 UI 아이콘 없음)를 `components/`에 돌림
- [x] **Step 6: 커밋** `feat(ui): 알약 버튼·동그라미 버튼·틴트 면·움직임 조각과 떠 있는 하단 탭`

**확인 항목:** 탭 구조·순서·라우트 그대로 · 3개 탭 모두 글자 · 동작 줄이기 처리 · 문구 변경 없음.

### Task 3: 챌린지 탭·챌린지 상세·랭킹·만들기/고치기

**Depends on:** M10-T2, M8-T11, M8-T13

**Files:**
- Modify: `app/(tabs)/index.tsx`, `src/features/challenge-tab/ChallengeCard.tsx`, `app/challenge/[id]/index.tsx`, `app/challenge/[id]/ranking.tsx`, `app/(modals)/challenge-new/[groupId].tsx`, `app/(modals)/challenge-edit/[id].tsx`, `src/features/challenges/**/*.tsx`(만들기·고치기 부품)
- Test: 기존 `src/features/challenge-tab/ChallengeCard.test.tsx`(요소 트리 단언은 정보가 그대로인지 확인하는 방향으로만 고침), 로직을 `src/`에 더하면 그 옆 테스트

**Interfaces:**
- Consumes: Task 2 조각, `FillBar`, 지금 정렬·카드 뷰(`card-view.ts`, `sort.ts`)

- [x] **Step 1:** `mobile-redesign-screen`으로 화면마다 감사 → 레버 순서(글씨·간격 → 색 → 상태 → 반응 → 재구성). 시안 1의 챌린지 탭·상세 배치를 따른다.
- [x] **Step 2: 챌린지 탭.** 큰 제목 머리 + 오른쪽 설정 `CircleButton`. 맨 위 `TintPanel`에는 지금 정렬에서 가장 먼저 오는 챌린지 카드를 크게(같은 정보·같은 기록 버튼), 아래는 흰 `Card` 목록. 카드 안: 챌린지 아이콘(틴트 바탕 둥근 칸), 제목, 그룹 이름, 형식 칩(CTAB-R10), 채움 막대가 숫자보다 먼저, 글자 있는 [기록하기] 알약(`accent`)과 비활성 이유 글(CTAB-R4). 카드 목록은 `FadeInUp`.
- [x] **Step 3: 상세·랭킹.** 머리 동그라미 버튼, 진행률은 `TintPanel` 안 큰 숫자 + 채움 막대, 멤버 하루 목록·랭킹 행은 흰 `Card` 행(76pt 전후). 새 기간 고르기나 그래프는 만들지 않는다.
- [x] **Step 4: 만들기·고치기 모달.** 입력·칩·단계 버튼을 알약 모양으로. 흐름·단계 수 그대로.
- [x] **Step 5: 점검** 앱을 연 뒤 기록 시작까지 2번 이내 그대로, 정보 누락 없음(바꾸기 전 화면과 항목 대조표를 PR 본문에), `npm run verify`, 에뮬레이터 전후 캡처(기본·큰 글씨)를 PR에 붙임. 캡처는 테스트 계정·시드 그룹으로만 찍고, PR·Artifact에 실제 사용자 이름·글·금액·얼굴이 나오지 않게 한다(보안 검토).
- [x] **Step 6: 커밋·PR** `feat(challenge): 챌린지 탭·상세·랭킹·만들기 브랜드 리디자인`
  - 2026-12-10: Step 5의 에뮬레이터 전후 캡처는 M10-T9로 넘김(조정자 결정 M10-T3-캡처: 로컬 DB 없음, 실제 사용자 정보 노출 위험). 항목 대조표는 PR 본문에.

### Task 4: 촬영·하루 영상·내 기록·글자판

**Depends on:** M10-T2, M7-T5, M7-T7, M8-T9

**Files:**
- Modify: `app/(modals)/record/[challengeId].tsx`, `src/features/records/*.tsx`, `app/challenge/[id]/reel/[userId]/[day].tsx`, `src/features/reel/*.tsx`, `app/(tabs)/my-records.tsx`, `app/my-records/[day].tsx`, `src/features/my-records/*.tsx`, `components/clip-caption.tsx`
- Test: `components/clip-caption.test.tsx`

**Interfaces:**
- Consumes: Task 1 `BRAND_FONT`·`resolveFont`, Task 2 조각, `cameraColors`

- [ ] **Step 1: 실패 테스트** `clip-caption.test.tsx`: `REEL-R4: 글자판 글씨는 브랜드 글꼴(촬영 시각 Bold, 메모·입력값 Regular)`, 기존 크기·줄 수 단언 유지
- [ ] **Step 2: 실패 확인** `npx jest components/clip-caption` FAIL
- [ ] **Step 3:** `ClipCaption`의 `Text`에 `resolveFont`를 적용. 글자판 비율·위치는 그대로(앱 화면과 mp4가 같은 모양, 용어집 "글자판"). 새김 PNG(`caption-snapshot`)는 앱 시작 때 불러온 글꼴을 쓰므로 따로 기다리지 않는다. 이 사실을 코드 주석과 `MOBILE-DESIGN.md` 7장에 적는다.
- [ ] **Step 4: 통과 확인** `npx jest components/clip-caption src/features/reel src/features/records` PASS
- [ ] **Step 5: 화면.** 촬영 화면 셔터는 `record`(코랄) 하나, 크기 `control.recordButton` 그대로. 하루 영상·멤버별 하루 목록·내 기록 목록·캘린더·날짜 화면은 틴트 면 + 흰 카드 + 채움 칸(숫자보다 먼저). "올리는 중" 표시와 대기열 동작은 그대로.
- [ ] **Step 6: 점검** 캡처는 테스트 계정·시드 그룹으로만 찍고, PR·Artifact에 실제 사용자 이름·글·금액·얼굴이 나오지 않게 한다(보안 검토). 기존 `src/features/records/*.test.ts`·`src/features/reel/*.test.ts`·`src/features/my-records/*.test.ts` 전부 통과, 에뮬레이터 전후 캡처(촬영 가로·세로, 하루 영상 저장 mp4의 글자판 포함), `npm run verify`
- [ ] **Step 7: 커밋·PR** `feat(records): 촬영·하루 영상·내 기록 브랜드 리디자인과 글자판 글꼴`

### Task 5: 채팅 DM 조사와 끌어서 답장 수락 기준(문서)

**Depends on:** M10-T1

**Files:**
- Create: `docs/design-docs/brand-redesign/chat-dm-research.md`
- Modify: `docs/specs/03-chat/requirements.md`(CHAT-R19에 줄 추가)

- [x] **Step 1: 조사(사용자 지시).** 인스타그램 DM 화면 이미지(공식 도움말·보도 자료·앱 스토어 스크린샷 등 공개 자료)를 찾아 본다: 1대1·그룹방, 말풍선 묶음과 모서리, 프로필 사진 위치, 시각 구분, 사진 메시지, 답장(끌기·원래 말 겹치기), 리액션 위치, 입력창, 머리. `chat-dm-research.md`에 항목마다 "본 것 / 가져옴 / 가져오지 않음(이유)"과 출처 링크를 적는다. 이미지 파일은 넣지 않는다. 결론은 설계 7장(흰 바탕, 상대 `surfaceMuted`·나 `brand`, 묶음 간격 2pt, 붙는 쪽 모서리 6, 묶음 맨 아래 프로필 사진, 그룹방 묶음 위 이름, 답장 원래 말 옅게 겹침, 리액션 말풍선 아래 모서리 칩, 알약 입력창)과 다르면 차이를 적고 설계를 따른다.
- [x] **Step 2: 수락 기준 추가.** CHAT-R19에 다음 줄을 더한다(기존 줄은 그대로): "WHEN 멤버가 저장된 메시지 말풍선을 안쪽으로 끌어(상대 말풍선은 오른쪽, 내 말풍선은 왼쪽) 정한 거리를 넘겨 놓으면 THE 앱 SHALL 길게 눌러 [답장]을 고른 것과 똑같이 입력창 위에 원래 메시지를 붙인다. 길게 눌러 [답장]이 나오지 않는 메시지는 끌어도 붙지 않고, 세로로 더 많이 움직인 끌기는 스크롤로 본다(2026-12-09 결정, 브랜드 리디자인 설계 6장)."
- [x] **Step 3: 커밋·PR** `docs(m10): 인스타그램 DM 조사와 끌어서 답장 수락 기준` — 기준 문서 PR이라 사람이 머지하거나 `pr-review` 결정 세션에서 승인받는다(CLAUDE.md 커밋·머지).

### Task 6: DM형 채팅과 끌어서 답장

**Depends on:** M10-T2, M10-T5, M7-T10, M8-T8, M9-T3

**Files:**
- Create: `src/features/chat/bubble-run.ts`, `src/features/chat/bubble-run.test.ts`, `src/features/chat/swipe-reply.ts`, `src/features/chat/swipe-reply.test.ts`
- Modify: `src/features/chat/{MessageList,MessageBubble,ChatRoom,Composer,ReplyQuote,SystemMessage,ImageMessage,NotificationsOffBanner}.tsx`, `src/features/chat/index.ts`(+`index.test.ts` 공개 이름 목록), `app/group/[id]/index.tsx`(채팅 머리), `app/direct/[userId].tsx`, 쪽지 카드 부품(`src/features/notes/*.tsx` 중 채팅에 그리는 것)
- Test: 위 두 테스트, 기존 `MessageList.test.tsx`·`Composer.test.tsx`·`ReplyQuote.test.tsx`·`SystemMessage.test.tsx` 계속 통과

**Interfaces:**
- Consumes: `ChatMessage`(`message-cache.ts`), `formatMessageTime`(`message-time.ts`), `onReply(target: ReplyTarget)`(`MessageList.tsx:73`), 길게 누르기 메뉴의 [답장] 판정(지금 `MessageList.tsx`에서 메뉴 항목을 정하는 조건을 함수로 빼서 두 곳이 같이 씀)
- Produces:
  - `type RunPos = 'single' | 'first' | 'middle' | 'last'`, `RUN_GAP_MS = 5 * 60_000`, `bubbleRun(prev: RunItem | undefined, cur: RunItem, next: RunItem | undefined): RunPos` — `RunItem = { userId: string; createdAt: string; kind: 'bubble' | 'other' }`. 같은 사람·둘 다 `bubble`(글·사진)·간격 `RUN_GAP_MS` 이하·같은 day_key 날이면 이어짐
  - `SWIPE_REPLY_THRESHOLD = 56`, `SWIPE_MAX = 72`, `isHorizontalSwipe(dx: number, dy: number): boolean`(|dx| > 12이고 |dx| > 2×|dy|), `swipeOffset(dx: number, side: 'mine' | 'theirs'): number`(상대 [0, 72], 나 [-72, 0]으로 자름), `swipeReleasedToReply(dx: number, side): boolean`(|swipeOffset| ≥ 56)
  - `canReplyTo(m: ChatMessage, opts: { blocked: boolean }): boolean` — 길게 누르기 [답장]과 끌어서 답장이 같이 쓴다

- [ ] **Step 1: 실패 테스트**
  - `bubble-run.test.ts`: `M10: 같은 사람이 5분 안에 잇달아 보낸 글·사진은 first·middle·last`, `M10: 5분 넘게 떨어지면 새 묶음`, `M10: 다른 사람 메시지·활동 소식·쪽지가 끼면 묶음이 끊김`, `M10: 혼자면 single`, `M10: 날이 바뀌면 묶음이 끊김`
  - `swipe-reply.test.ts`: `CHAT-R19: 상대 말풍선은 오른쪽으로 56 이상 끌어 놓으면 답장`, `CHAT-R19: 내 말풍선은 왼쪽으로 56 이상 끌어 놓으면 답장`, `CHAT-R19: 56보다 적게 끌면 답장 아님`, `CHAT-R19: 바깥쪽으로 끌면 0에 머묾`, `CHAT-R19: 72보다 멀리 끌어도 72에서 멈춤`, `CHAT-R19: 세로 움직임이 큰 끌기는 답장 끌기로 보지 않음`, `CHAT-R19: 길게 누르기 [답장]이 없는 메시지는 끌어도 답장이 붙지 않음`(보내는 중, 보내지 못함, 차단해 접힘 → `canReplyTo` false)
  - `MessageList.test.tsx`(기존 길게 누르기 [답장]·접근성 동작 테스트 유지) + `CHAT-R19: 끌기 문턱을 넘긴 놓기는 onReply({ kind: 'message', id })를 부른다`(말풍선 래퍼의 responder 핸들러에 `fireEvent`로 `onResponderMove`·`onResponderRelease`를 보냄), `CHAT-R19: 차단해 접힌 행과 보내는 중 행은 끌어도 onReply를 부르지 않음`(보안 검토 ★). 이 두 테스트로 report M10 T6에서 `## 보안 확인` 표의 M10-T5 `미룸` 행을 다시 판정한다(#321, PR `## 이슈`에 `Closes #321`)
- [ ] **Step 2: 실패 확인** `npx jest src/features/chat` FAIL
- [ ] **Step 3: 구현** `bubble-run.ts`·`swipe-reply.ts`, 메뉴 조건을 `canReplyTo`로 뺌
- [ ] **Step 4: 통과 확인** `npx jest src/features/chat` PASS
- [ ] **Step 5: 화면(Task 5 조사 문서대로).** 채팅 바탕 `surface`, 상대 말풍선 `surfaceMuted`·내 말풍선 `brand`/`onBrand`, 반지름 22·붙는 쪽 6, 묶음 안 간격 2pt·묶음 사이 12pt, 상대 프로필 사진은 묶음 `last`(또는 `single`)에만, 그룹방은 `first` 위에 이름(1대1은 숨김). 시각은 묶음 `last` 아래에 보여 각 메시지의 시각이 화면에서 사라지지 않게 하고, 접근성 레이블은 메시지마다 보낸 사람·시각 그대로(CHAT-R9). 답장 말풍선은 원래 것을 옅은 면으로 위에 겹침(모양만 바꾸고 `quoteView` 결과만 그린다. 볼 수 없는 메시지는 지금처럼 "볼 수 없는 메시지예요"). 리액션은 말풍선 아래 모서리에 겹친 작은 칩. 활동 소식은 가운데 카드(지금 정보 그대로, 썸네일은 더하지 않음: 보안 검토 ★, 숨긴 기록이 다시 보이지 않게), 쪽지는 `tintSun` 카드에 지금 [답하기] 버튼. 입력창은 알약(`surfaceMuted`) + 왼쪽 동그라미 사진 버튼, 쓰는 중 모양 바꾸기는 하지 않음. 머리: 뒤로, 방 사진·이름·인원, 쪽지 보내기·방 정보 `CircleButton`(지금 있는 버튼만, 위치만 옮김).
- [ ] **Step 6: 끌기 연결.** 끌기 응답기는 `is_blocked_sender` 접기 분기(`MessageList.tsx:135`) 뒤, 저장된(`saved`) 행에만 붙인다(보안 검토 ★). 말풍선 래퍼에 `PanResponder`(`onMoveShouldSetPanResponder`는 `isHorizontalSwipe` 그리고 `canReplyTo`). 끄는 동안 말풍선이 `swipeOffset`만큼 움직이고 답장 화살표 아이콘(장식)이 나타남, 놓으면 `motion.overshoot` 곡선으로 돌아감(동작 줄이기면 바로 돌아감), 문턱을 넘겼으면 `onReply`. 목록 세로 스크롤을 막지 않는다. 진동은 넣지 않는다(Android `VIBRATE` 권한을 더하면 네이티브 다시 빌드가 필요).
- [ ] **Step 7: 점검** 캡처는 테스트 계정·시드 그룹으로만 찍고, PR·Artifact에 실제 사용자 이름·글·금액·얼굴이 나오지 않게 한다(보안 검토). 에뮬레이터: 그룹방·1대1에서 글·사진·답장·리액션·활동 소식·쪽지·보내는 중·보내지 못함·차단해 접힌 메시지, 큰 글씨 모드, 끌기와 세로 스크롤 전후 캡처. 키보드가 입력줄을 가리지 않는지(N-01). `npm run verify`
- [ ] **Step 8: 커밋·PR** `feat(chat): DM형 채팅과 말풍선 끌어서 답장(CHAT-R19)`

### Task 7: 그룹 목록·그룹 화면·그룹 정보·차단 관리·초대

**Depends on:** M10-T2, M8-T12, M9-T2

**Files:**
- Modify: `app/(tabs)/groups/index.tsx`, `app/group/[id]/index.tsx`(채팅 바깥 부분), `app/(modals)/group-info/[id].tsx`, `app/(modals)/group-bans/[id].tsx`, `app/(modals)/group-new.tsx`, `app/invite/[code].tsx`, `src/features/groups/*.tsx`, `src/features/direct/*.tsx`

- [ ] **Step 1:** `mobile-redesign-screen`으로 감사 → 레버 순서. 그룹 목록은 큰 제목 머리 + 흰 `Card` 행(방 사진, 이름, 마지막 메시지, 안 읽은 수, "알림 꺼짐" 표시 그대로). 그룹 정보는 묶음마다 흰 카드, 스위치 행(`SwitchRow`) 그대로, 위험한 동작(나가기·삭제) 확인 단계 그대로.
- [ ] **Step 2: 점검** 캡처는 테스트 계정·시드 그룹으로만 찍고, PR·Artifact에 실제 사용자 이름·글·금액·얼굴이 나오지 않게 한다(보안 검토). 정보 누락 없음 대조표, 확인 단계 유지, 에뮬레이터 전후 캡처, `npm run verify`
- [ ] **Step 3: 커밋·PR** `feat(groups): 그룹 목록·그룹 정보·초대 브랜드 리디자인`

### Task 8: 설정·로그인·온보딩과 로고

**Depends on:** M10-T2, M9-T2

**Files:**
- Create: `assets/brand/app-icon.png`(1024×1024, 불투명 밝은 바탕), `assets/brand/adaptive-foreground.png`(1024×1024, 투명, 심볼을 가운데 안전 영역 66% 안에), `assets/brand/adaptive-monochrome.png`(심볼 실루엣 한 색), `assets/brand/splash.png`, `assets/brand/favicon.png`, `assets/brand/login-logo.png`(가로 로고를 화면용 크기로 줄인 것)
- Modify: `app.config.ts`(`icon`, `android.adaptiveIcon`의 `foregroundImage`·`monochromeImage`·`backgroundColor`(밝은 단색, `backgroundImage`는 지움), 스플래시 그림·바탕색, `web.favicon`), `src/lib/app-config.test.ts`, `app/(auth)/login.tsx`, `app/(auth)/onboarding.tsx`, `app/(modals)/settings.tsx`, `app/(modals)/settings/{profile,blocked,delete-account}.tsx`, `src/features/auth/strings.ts`(로고 레이블), `web/` 심볼 그림과 `web/*/index.html`의 아이콘 링크, `assets/brand/README.md`(만든 파일과 방법)
- Delete: 쓰지 않게 된 `assets/icon.png`, `assets/android-icon-*.png`, `assets/splash-icon.png`, `assets/favicon.png`(다른 곳에서 안 쓰는지 grep 확인 후)

- [ ] **Step 1: 실패 테스트** `app-config.test.ts`: `M10: 앱 아이콘·적응형 아이콘·단색 아이콘·스플래시·favicon은 assets/brand의 부팅 심볼 파일을 가리키고 파일이 있다`(`fs.existsSync`), `M10: 적응형 아이콘 backgroundImage는 없고 backgroundColor는 밝은 단색`, 기존 권한 문구 테스트 유지
- [ ] **Step 2: 실패 확인** `npx jest src/lib/app-config` FAIL
- [ ] **Step 3: 그림 파일 만들기.** `booting-symbol-v1.png`·`booting-logo-v1.png`를 늘이거나 다시 그리지 않고 크기·여백·바탕만 바꾼다(작업자 PC의 이미지 도구, 저장소에 새 의존성 없음). 단색 아이콘은 알파 채널을 한 색으로 채운다. 스플래시 설정에 새 플러그인을 더해야 하면 이미 설치된 것만 쓴다(새 네이티브 모듈 금지).
- [ ] **Step 4: 통과 확인** `npx jest src/lib/app-config` PASS
- [ ] **Step 5: 화면.** 로그인·온보딩 위쪽에 가로 로고(`accessibilityLabel`은 `strings.ts`의 "부팅"), 카카오·Apple·구글 버튼은 각 사 가이드 모양 그대로. 설정은 묶음마다 흰 카드, 로그아웃·계정 삭제 확인 단계 그대로(`scripts/auth-screens-safety.test.ts` 통과).
- [ ] **Step 6: 점검** 캡처는 테스트 계정·시드 그룹으로만 찍고, PR·Artifact에 실제 사용자 이름·글·금액·얼굴이 나오지 않게 한다(보안 검토). `npm run verify`, 에뮬레이터 로그인·온보딩·설정 전후 캡처. 앱 아이콘·스플래시는 새 네이티브 빌드에서만 보이므로 dev client를 다시 만들 수 있으면 Android에서 확인하고, 못 하면 Task 10에 넘긴다.
- [ ] **Step 7: 커밋·PR** `feat(brand): 앱 아이콘·스플래시·로그인 로고와 설정 리디자인`

### Task 9: Android 에뮬레이터 전체 확인과 회귀 점수

**Depends on:** M10-T3, M10-T4, M10-T6, M10-T7, M10-T8

**Files:**
- Modify: `docs/design-docs/redesign-review.md`(M10 절 추가), `design-baseline.json`, `MOBILE-DESIGN.md` 11장(마감 상태)

- [ ] **Step 1:** 모든 화면을 기본 글씨·큰 글씨 모드·OS 최대 글꼴로 캡처(떠 있는 탭 바, 알약 버튼, 말풍선 묶음이 잘리지 않는지 — Review Focus 5). 캡처는 저장소에 넣지 않고 Artifact에 올린다. 화면 속 실제 이름·금액은 문서에 적지 않는다. 캡처는 테스트 계정·시드 그룹으로만 찍고, PR·Artifact에 실제 사용자 이름·글·금액·얼굴이 나오지 않게 한다(보안 검토).
- [ ] **Step 2:** `mobile-design-review` 회귀 모드로 점수를 매기고 두 중심 점수(`recordsBeforeNumbers`)와 기록까지 누르는 횟수가 M6 마감 값(12/21, 시작까지 2번, 완료까지 3번) 이상인지 비교한다. 나빠졌으면 원인 화면을 고치는 후속 이슈(`followup`)를 만든다.
- [ ] **Step 3:** 동작 줄이기를 켜고 눌림·나타남·끌어서 답장 돌아옴·탭 전환이 즉시 바뀌는지 확인한다.
- [ ] **Step 4: 커밋·PR** `docs(m10): 브랜드 리디자인 회귀 리뷰와 기준선`

### Task 10: M10 완료 판정 [HUMAN-GATE: mac, device]

**Depends on:** M10-T9

- [ ] **Step 1:** [HUMAN-GATE: mac] iOS 개발 빌드에서 Wanted Sans·앱 아이콘·스플래시·떠 있는 탭·끌어서 답장 확인
- [ ] **Step 2:** [HUMAN-GATE: device] 실기기(iOS, Android): 앱 아이콘(적응형·단색 테마 아이콘), 큰 글씨, 끌어서 답장과 세로 스크롤, 합친 mp4 글자판 글꼴. 기존 실기기 게이트 묶음과 합친다.

---

## 보안 검토

| 위험 | 공격 시나리오 | 대응 | 위치 | 검증 테스트 |
|---|---|---|---|---|
| 답장을 붙이면 안 되는 메시지에 끌어서 답장이 붙음 | 내가 차단한 사람의 접힌 메시지나 보내는 중·보내지 못한 메시지를 옆으로 끌어 답장을 붙여 보내면, 차단한 사람의 메시지를 인용한 답장이 방에 올라간다 | 기존: 길게 누르기 조건(`isServerRow`, `is_blocked_sender && !mine`)을 `canReplyTo`로 빼서 두 입력 방식이 같이 쓰고 `onMoveShouldSetPanResponder`에서 확인 | Task 6 Step 1·3·6, `src/features/chat/swipe-reply.ts`, `MessageList.tsx:135,147` | `CHAT-R19: 길게 누르기 [답장]이 없는 메시지는 끌어도 답장이 붙지 않음` |
| 단위 함수는 맞는데 화면 연결에서 빠짐 | `canReplyTo` 테스트는 통과하는데 끌기 응답기를 차단 분기보다 먼저 감싸면 접힌 행·보내는 중 행도 끌린다 | ★ 끌기 응답기는 접기 분기 뒤 저장된 행에만 붙이고, MessageList 수준 테스트로 확인 | Task 6 Step 1·6, `MessageList.test.tsx` | `CHAT-R19: 차단해 접힌 행과 보내는 중 행은 끌어도 onReply를 부르지 않음` |
| 답장 미리보기가 숨긴 내용을 보임 | 원래 말을 옅게 겹치는 새 모양이 `quoteView`의 볼 수 없음 판정을 거치지 않고 본문을 그대로 그린다 | 기존: `quoteView`가 차단·조회 불가를 "볼 수 없는 메시지예요"로 바꿈(`reply.ts:87,91`). 모양만 바꾸고 `quoteView` 결과만 그린다 | Task 6 Step 5, `src/features/chat/ReplyQuote.tsx` | 기존 `ReplyQuote.test.tsx`·`reply.test.ts` 유지(작업자가 볼 수 없음 상태 단언이 있는지 확인) |
| 활동 소식 카드 썸네일이 숨긴 기록을 다시 보임 | 지금 없는 썸네일을 기록 경로로 서명 URL을 바로 만들어 넣으면, 신고해 숨긴 기록의 썸네일이 채팅에 다시 보인다 | ★ 활동 소식 카드에 썸네일을 더하지 않는다(지금 정보 그대로, Global Constraints와도 맞음) | Task 6 Step 5, `src/features/chat/SystemMessage.tsx` | 기존 `SystemMessage.test.tsx` 유지 |
| 전후 캡처에 실제 그룹 내용이 담겨 밖으로 나감 | 실제 가족 그룹 데이터가 있는 DB에 붙인 에뮬레이터로 캡처하면 이름·채팅 글·금액·얼굴이 PR 첨부나 Artifact로 그룹 밖에 퍼진다 | ★ 모든 캡처는 테스트 계정·시드 그룹으로만 찍고 실제 사용자 정보가 나오지 않게 한다 | Task 3 Step 5, Task 4 Step 6, Task 6 Step 7, Task 7 Step 2, Task 8 Step 6, Task 9 Step 1 | 자동 테스트 없음(PR 점검 항목) |
| 남의 내 제목(`custom_title`)이 보임 | 상세 머리나 맨 위 큰 카드(`TintPanel`)를 새로 짜며 참여자 목록 쪽 데이터로 제목을 그리면 남이 자기에게만 보이게 정한 제목이 내 화면에 나온다 | 기존: 내 제목은 본인 행으로만 가져오고 DB가 남의 행을 0행으로 막는다. 화면은 지금처럼 `detail.myTitle`·카드 뷰 값만 쓴다 | Task 3 Step 2·3, `src/features/challenges/queries.ts` | `CHL-R13: 남의 custom_title은 challenge_participants에서 0행, public view에는 행이 있음`, `CTAB-R3: custom_title은 본인 것만` |
| 랭킹이 꺼진 챌린지에서 순위가 보임 | 랭킹 행을 흰 `Card`로 바꾸며 랭킹 켜기 확인을 빼거나 다른 조회로 순위를 그리면 끈 챌린지에서도 순위가 보인다 | 기존: 랭킹 버튼은 `detail.rankingEnabled`일 때만, 랭킹 조회는 꺼졌거나 그룹 밖이면 DB가 0행. 새 조회를 더하지 않는다 | Task 3 Step 3, `app/challenge/[id]/ranking.tsx` | `RANK-R5: 비멤버 0행, 참여 취소자 제외, ranking_enabled false면 0행`, `RANK-R11: update_challenge로 끄면 다음 조회 0행, 다시 켜면 돌아온다` |
| 고칠 권한 없는 사람이 고치기 모달을 씀 | 고치기 버튼을 알약으로 바꾸며 `canManage` 조건이 빠지면 일반 멤버가 고치기 화면에 들어가 저장을 시도한다 | 기존: 버튼은 `canManage.data === true`일 때만, 저장은 `update_challenge`에서 DB가 다시 거부 | Task 3 Step 3·4, `app/(modals)/challenge-edit/[id].tsx` | `CHL-R11: 일반 멤버는 not_allowed`, `CHL-R11: 그룹 멤버가 아닌 사람과 없는 챌린지는 not_allowed` |
| 글꼴·그림을 밖에서 불러옴 | 글꼴을 CDN에서 불러오거나 `web/`에 외부 글꼴 링크를 넣으면 사용자·방문자 접속 정보가 제3자에게 가고 받은 파일이 바뀌어도 모른다 | 기존: 공식 릴리스 정적 TTF 세 개를 저장소에 넣고 `require`로 불러옴, 출처·버전·OFL을 `README.txt`에. `web/`은 심볼 그림·아이콘 링크만 바꿈 | Task 1 Step 3·5, Task 8 Files | `M10: brandFontAssets 키는 BRAND_FONT 값 세 개` |
| 글꼴 대기 화면이 로그인 판정을 건너뜀 | 글꼴을 기다리는 분기를 `AuthGate`의 `Stack.Protected` 판정과 따로 두면, 다 불러온 뒤 보호된 화면이 판정 없이 열린다 | 기존: `fontsReady`가 false인 동안 지금 로딩 화면만 유지하고, 그 뒤에는 기존 판정을 그대로 거친다(review M10 T1, 2026-12-09) | Task 1 Step 5, `app/_layout.tsx` | `M10: 불러오는 중이면 fontsReady는 false` |
| 새 자산에 비밀이나 개인 정보가 섞임 | 로고에서 만든 PNG나 문서에 작업자 PC 경로·메타데이터가 들어간다 | 기존: 그림은 크기·여백·바탕만 바꾸고, 조사 문서에는 이미지 없이 출처 링크만 | Task 5 Step 1, Task 8 Step 3 | 자동 테스트 없음 |
| 새 기준 문장이 끌어서 답장 범위를 길게 누르기보다 넓힘 | 기준에 "길게 눌러 [답장]이 안 나오는 메시지 제외"가 빠지면 Task 6 구현이 차단해 접힌 메시지나 보내는 중 메시지까지 끌어서 인용하게 된다 | 기존: Step 2 문장에 "길게 눌러 [답장]을 고른 것과 똑같이"와 "길게 눌러 [답장]이 나오지 않는 메시지는 끌어도 붙지 않고"가 있고, CHAT-R19의 같은 방 DB 확인·원래 내용 복사 안 함·볼 수 없음 표시 줄은 그대로 둔다(review M10 T5, 2026-12-09) | Task 5 Step 2, `docs/specs/03-chat/requirements.md:105` | `CHAT-R19: 길게 누르기 [답장]이 없는 메시지는 끌어도 답장이 붙지 않음` |
| 아바타 사진 주소가 겉으로 드러남 | `Avatar` 모양을 바꾸다가 사진 주소(서명 URL일 수 있음)를 접근성 레이블이나 로그에 넣으면 화면 낭독기·로그에 주소가 남는다 | 기존: 주소는 화면 표시에만 쓰고 레이블은 부르는 쪽이 넘긴 `label`(review M10 T2, 2026-12-09). 모양만 바꾼다 | Task 2 Step 3, `components/avatar.tsx` | `M10: 아바타 사진 주소는 접근성 레이블에 들어가지 않는다` |
| 탭 구조를 바꾸다 로그인 확인을 건너뜀 | 탭 라우트·화면 이름이 바뀌면 로그인 판정 없이 탭 화면에 들어가는 길이 생긴다 | 기존: 로그인 판정은 `app/_layout.tsx`에 있고 Task 2는 `tabBarStyle`·아이콘·라벨만 바꾼다(확인 항목 "탭 구조·순서·라우트 그대로") | Task 2 Step 3, `app/(tabs)/_layout.tsx` | `M10: 탭 라우트 이름과 순서는 index·groups/index·my-records 그대로` |

### 제안하지 않은 것
- 글꼴 파일 해시 기록 — 공식 저장소에서 한 번 받아 커밋하므로 커밋 뒤 바뀔 경로가 없다.
- 끌어서 답장의 DB 쪽 검증 추가 — 답장 대상이 같은 방인지는 이미 DB가 확인하고(CHAT-R19), 저장 경로는 같은 `onReply`다.
- 진동용 Android 권한 — `VIBRATE`를 더하면 네이티브 다시 빌드가 필요해 계획 제약에 걸린다. 진동을 넣지 않는다(Task 6 Step 6).
- 신고로 숨긴 메시지를 끌어서 답장 — 신고한 메시지는 캐시에서 빠져(`src/features/social/report/hide-in-cache.ts`) 끌 행이 없다.
- 글꼴·로고 라이선스 — 보안 기준 문서 범위 밖, Task 1 Step 3에 있다.

## 보안 확인

| 위험 | 대응 전(이 대응이 없으면 생기는 일) | 대응 후 | 구현 | 테스트 | 판정 |
|---|---|---|---|---|---|
| 글꼴·그림을 밖에서 불러옴 | CDN이나 외부 URL에서 글꼴을 받으면 사용자 접속 정보가 제3자에게 가고, 받은 파일이 바뀌어도 알 수 없음 | 공식 릴리스 정적 TTF 세 개를 저장소에 넣고 `require`로만 불러옴(테스트가 값이 번들 자산 번호인지 확인). 출처·버전·OFL은 `assets/fonts/README.txt` | `src/lib/theme/fonts.ts:11` | `M10: brandFontAssets 키는 BRAND_FONT 값 세 개` | 구현됨 |
| 글꼴 대기 화면이 로그인 판정을 건너뜀 | 글꼴을 다 불러온 뒤 보호된 화면이 판정 없이 열림 | `AuthGate` 안에서 모든 훅 뒤에 스피너만 돌려주고, 그 뒤 기존 오류·로딩·`Stack.Protected` 판정을 그대로 거침 | `app/_layout.tsx:90` | `M10: 불러오는 중이면 fontsReady는 false` | 구현됨 |
| 새 기준 문장이 끌어서 답장 범위를 길게 누르기보다 넓힘 | 기준에 제외 조건이 빠지면 M10-T6 구현이 차단해 접힌 메시지나 보내는 중 메시지까지 끌어서 인용함 | CHAT-R19 추가 줄에 "길게 눌러 [답장]을 고른 것과 똑같이"와 "길게 눌러 [답장]이 나오지 않는 메시지는 끌어도 붙지 않고"가 계획 문장 그대로 있고, 같은 방 DB 확인·원래 내용 복사 안 함·볼 수 없음 표시 줄은 그대로 | `docs/specs/03-chat/requirements.md:105` | M10-T6 몫(Task 6 Step 1에서 만드는 CHAT-R19 끌기 테스트, 이 PR에는 없음) | 미룸: 검증 테스트는 M10-T6 Step 1에서 만듦, report M10 T6에서 다시 판정(#321) |
| 새 자산에 비밀이나 개인 정보가 섞임 | 조사 문서에 작업자 PC 경로·이미지·남의 대화가 들어감 | 조사 문서에 이미지 파일 없음, 공개 발표 페이지 출처 링크만. PC 경로·이메일 패턴 없음 | `docs/design-docs/brand-redesign/chat-dm-research.md:3` | 자동 테스트 없음 | 미룸: 자동 테스트 없음, PR 리뷰에서 사람이 확인(#321) |
| 아바타 사진 주소가 겉으로 드러남 | 사진 주소(서명 URL일 수 있음)가 접근성 레이블이나 로그에 들어가 화면 낭독기·로그에 남음 | 주소는 그림 `source`에만 쓰고 레이블은 부르는 쪽이 넘긴 `label` | `components/avatar.tsx:26` | `M10: 아바타 사진 주소는 접근성 레이블에 들어가지 않는다` | 구현됨 |
| 탭 구조를 바꾸다 로그인 확인을 건너뜀 | 탭 라우트 이름이 바뀌면 로그인 판정 없이 탭 화면에 들어가는 길이 생김 | 탭 라우트 이름·순서(`index`, `groups/index`, `my-records`) 그대로, 모양(`screenOptions`)만 바꿈. 로그인 판정 `Stack.Protected`는 손대지 않음 | `app/(tabs)/_layout.tsx:98`, `app/_layout.tsx:154` | `M10: 탭 라우트 이름과 순서는 index·groups/index·my-records 그대로` | 구현됨 |
| 남의 내 제목(`custom_title`)이 보임 | 상세 머리나 맨 위 큰 카드를 새로 짜며 남이 자기에게만 보이게 정한 제목이 내 화면에 나옴 | 내 제목은 본인 행으로만 가져온다. 상세 머리는 `detail.myTitle`, 큰 카드·목록 카드는 `cardView`의 `displayTitle`만 쓴다. 남의 행은 DB가 0행으로 막음 | `src/features/challenges/queries.ts:36`, `app/challenge/[id]/index.tsx:184`, `src/features/challenge-tab/card-view.ts:42` | `CHL-R13: 남의 custom_title은 challenge_participants에서 0행, public view에는 행이 있음`, `CTAB-R3: custom_title은 본인 것만` | 구현됨 |
| 랭킹이 꺼진 챌린지에서 순위가 보임 | 랭킹 행을 `Card`로 바꾸다 켜기 확인이 빠지거나 새 조회가 생기면 끈 챌린지에서도 순위가 보임 | 랭킹 버튼은 `detail.rankingEnabled`일 때만, `ranking.tsx`는 모양만 바뀌고 새 조회 없음. 꺼졌거나 그룹 밖이면 DB가 0행 | `app/challenge/[id]/index.tsx:277`, `app/challenge/[id]/ranking.tsx:87` | `RANK-R5: 비멤버 0행, 참여 취소자 제외, ranking_enabled false면 0행`, `RANK-R11: update_challenge로 끄면 다음 조회 0행, 다시 켜면 돌아온다` | 구현됨 |
| 고칠 권한 없는 사람이 고치기 모달을 씀 | 버튼 모양을 바꾸다 `canManage` 조건이 빠지면 일반 멤버가 고치기 화면에 들어가 저장을 시도함 | 버튼 조건 `canManage.data === true` 그대로, 저장은 `update_challenge`에서 DB가 다시 거부 | `app/challenge/[id]/index.tsx:333` | `CHL-R11: 일반 멤버는 not_allowed`, `CHL-R11: 그룹 멤버가 아닌 사람과 없는 챌린지는 not_allowed` | 구현됨 |
| 전후 캡처에 실제 그룹 내용이 담겨 밖으로 나감 | 실제 그룹 데이터로 캡처하면 이름·글·금액·얼굴이 PR 첨부로 그룹 밖에 퍼짐 | 이번 PR은 캡처를 찍지도 붙이지도 않는다(조정자 결정 M10-T3-캡처로 M10-T9로 넘김). T9 Step 1에 같은 대응(테스트 계정·시드 그룹만)이 그대로 있음 | 없음(PR에 첨부 없음) | 자동 테스트 없음(PR 점검 항목) | 구현됨 |

- 2026-12-09 report M10 T2: 처음 판정에서 2행 모두 누락(코드 대응은 맞지만 단언하는 테스트가 없음)이어서 `components/avatar.test.tsx`, `components/tab-routes.test.tsx`를 더해 고쳤다. 표에 없던 지적·사람이 결정할 것·다음 단계로 넘길 것 없음.
- 2026-12-09 report M10 T1: 처음 판정에서 1행이 누락(테스트가 외부 URL 문자열도 통과시킴)이어서 `typeof asset === 'number'` 단언을 더해 고쳤다. 표에 없던 지적·사람이 결정할 것·다음 단계로 넘길 것 없음.
- 2026-12-09 report M10 T5: 문서 Task라 두 행 모두 자동 테스트로 확인할 수 없어 `미룸`(#321). 실제 보안 결함은 없음. 표에 없던 지적은 `## 보안 검토` 위치 줄 번호(:95 → :105) 하나로 고침.

- 2026-12-10 report M10 T3: 처음 판정에서 캡처 행이 누락(Step 5 미체크, 캡처 근거 없음)이었다. 조정자 결정으로 이번 PR은 캡처를 찍지 않고 M10-T9로 넘겼으므로 노출 경로가 없어 구현됨으로 적었다. 나머지 3행은 `npm run test:db -- challenge-manage challenge-tab challenges ranking` 71개 통과. 표에 없던 지적·사람이 결정할 것·다음 단계로 넘길 것 없음.
## HUMAN-GATE 상태

| ID | 단계 | 상태 | blocks | 산출물 | 이슈 |
|---|---|---|---|---|---|
| M10-T10 | M10 | 남음 |  | M10 완료 판정(Mac 빌드·실기기 확인, Task 10) | #317 |
| M10-T10-S1 | M10 | 남음 |  | iOS 개발 빌드에서 Wanted Sans·앱 아이콘·스플래시·떠 있는 탭·끌어서 답장 확인 | #318 |
| M10-T10-S2 | M10 | 남음 |  | 실기기(iOS, Android) 앱 아이콘·큰 글씨·끌어서 답장·합친 mp4 글자판 글꼴 확인 | #319 |

## 진행
- 2026-12-09 계획 작성(일반 세션 `redesign-plan`), 사용자 승인. 아직 main에 머지되지 않음(머지 뒤 `/main-session`이 진행).
- 2026-12-09 M10-T1 완료(작업자 `m10/t1-tokens-fonts`): 색·글씨·글꼴·모서리·여백·움직임 토큰, Wanted Sans 세 굵기 런타임 불러오기, 입력창 9곳 글꼴, ADR-0041·MOBILE-DESIGN.md. 로컬 전체 verify는 메모리 부족으로 생략, CI로 확인(조정자 지시). 로컬은 lint·typecheck·jest 전체 통과.
- 2026-12-09 M10-T5 완료(작업자 `m10/t5-chat-dm-criteria`): 인스타그램 DM 공개 발표 이미지 조사(`docs/design-docs/brand-redesign/chat-dm-research.md`), CHAT-R19에 끌어서 답장 줄 추가. 기준 문서 PR이라 사람 머지 또는 `pr-review` 승인 필요.
- 2026-12-09 M10-T2 완료(작업자 `m10/t2-shared-tabbar`): `components/motion.tsx`(`PressScale`·`FadeInUp`·`useReduceMotion`), `AppButton` 알약, `CircleButton`·`Card`·`TintPanel`·`ScreenHeader`·`SegmentedControl`, `BackButton`을 동그라미 버튼으로, 떠 있는 알약 하단 탭, `src/lib/tab-bar-height.ts`. 화면에는 아직 새 조각을 붙이지 않았다(화면 Task 몫).
- 2026-12-10 M10-T3 완료(작업자 `m10/t3-screens`): 챌린지 탭(큰 제목 머리+설정 동그라미, 맨 위 `TintPanel` 큰 카드, 흰 `Card` 목록, `FadeInUp`), `ChallengeCard`(아이콘 칸·형식 칩·`featured`), 상세(내 진행 `TintPanel`, 참여자·올리는 중 `Card` 행), 랭킹(행마다 `Card` 76pt), 만들기·고치기 부품 알약 모양. 전후 캡처는 M10-T9로 넘김.

## 알게 된 것
- 2026-12-09 `app.config.ts`는 `expo-font` 플러그인으로 `NotoColorEmoji.ttf`를 Android 네이티브에 넣고 있다. Wanted Sans는 이 목록에 넣으면 네이티브 다시 빌드가 필요하므로 런타임 불러오기(`useFonts`)로 쓴다.
- 2026-12-09 채팅 메시지에도 리액션(SOC-R1, 6가지)이 있다. DM형에서도 남긴다.
- 2026-12-09 지금 채팅은 말풍선마다 시각을 보인다(`MessageBubble.tsx:40`). DM형에서는 묶음 끝에 보이고 접근성 레이블은 메시지마다 그대로 둔다(아래 결정 기록).
- 2026-12-09 지금 답장 진입은 길게 누르기 메뉴(`MessageList.tsx:151,238`)와 `ChatRoom`의 `onReplyChange`다. 끌어서 답장은 같은 `onReply({ kind: 'message', id })`를 부른다.
- 2026-12-09 M10-T2: `motion`(`src/lib/theme/motion.ts`)과 `motionDuration(ms, reduceMotion)`이 생겼다. 동작 줄이기 값은 지금처럼 `components/ui.tsx`의 `useReduceMotion()`을 쓴다. `radius.card` 28·`radius.panel` 32·`radius.lg` 20, `space.screen` 24.
- 2026-12-09 M10-T3, M10-T6: `brand` 글자는 `surface` 위에만 대비 4.5:1을 넘는다(`background` 위 4.13). `textPairs`에 있는 조합만 글자로 쓴다. `fill`·`sparkle` 위에는 글자를 두지 않는다.
- 2026-12-09 M10-T2, M10-T4: `AppText`를 거치지 않는 글자(입력창, 새 `Text`)는 `resolveFont(weight)`를 스타일에 펼쳐 넣는다(`fontWeight`는 `'normal'`). `fontWeight` 숫자를 직접 쓰면 Android에서 Wanted Sans 굵기가 안 바뀐다. `ClipCaption`(`components/clip-caption.tsx:41`)은 아직 `fontWeight`를 쓴다(Task 4 몫).
- 2026-12-09 M10-T10: 글꼴은 `app/_layout.tsx` `AuthGate`의 `useFonts(brandFontAssets)`로 불러오고, 불러오는 동안 로딩 화면이다. 실기기에서 첫 실행 깜빡임·글꼴 적용을 본다.
- 2026-12-09 `scripts/lint-rules.test.ts`가 jest를 동시에 두 번 돌리면 `src/features/zz-lint-*`, `src/lib/zz-lint/` 임시 폴더를 남길 수 있다. 커밋 전에 `git status`로 확인한다.
- 2026-12-09 M10-T6: 인스타그램 DM 조사 결과(`docs/design-docs/brand-redesign/chat-dm-research.md`)는 설계 6·7장과 같다. 다른 점 둘: 인스타그램·설계 7장은 시각을 끊긴 곳 가운데에 두고 계획은 묶음 끝에 둔다(계획 결정을 따름), 리액션 칩은 인스타그램이 내 말풍선에도 왼쪽 아래에 둔다(설계는 "아래 모서리"까지만, 시안 2를 따라 정함).
- 2026-12-09 M10-T6: 끌어서 답장 수락 기준은 `docs/specs/03-chat/requirements.md:105`(CHAT-R19 마지막 줄). 보안 확인 `미룸` 두 행(#321)은 T6의 `CHAT-R19: 길게 누르기 [답장]이 없는 메시지는 끌어도 답장이 붙지 않음` 테스트를 만든 뒤 report M10 T6에서 다시 판정한다.
- 2026-12-09 help.instagram.com은 자바스크립트로 그려져 본문을 읽지 못한다. 화면 모양은 Meta 뉴스룸·Instagram 블로그 발표 글의 이미지에서 확인했다(이미지는 저장소 밖에서만 열어 봄).
- 2026-12-09 M10-T3, M10-T4, M10-T6, M10-T7: 새 조각은 `@/components/ui`에서 가져온다. 움직임은 `@/components/motion`(`PressScale`, `FadeInUp({ index })`). `PressScale`은 Pressable 속성을 그대로 받고, 눌린 동안 모양은 `pressedStyle`로 준다(`style`은 함수가 아닌 값만. 기존 테스트가 `AppButton(...)`을 함수로 불러 `style`의 `minHeight`를 읽기 때문).
- 2026-12-09 M10-T3, M10-T7: 하단 탭 바는 화면 자리를 차지한다(겹쳐 띄우지 않음). 탭 화면 목록에 `useBottomTabBarHeight` 여백을 더하지 않는다(더하면 빈 공간이 두 번 생김).
- 2026-12-09 M10-T3, M10-T7: `SegmentedControl`은 만들기만 했다. 지금 고르기 UI는 `app/(tabs)/index.tsx:93`, `app/(tabs)/my-records.tsx:155`, `app/group/[id]/index.tsx:202`에 따로 있다. 옮길 때 각 칸의 접근성 역할(`tab`)과 선택 상태가 그대로인지 본다.
- 2026-12-09 M10-T3: `Card`는 `onPress`가 있을 때만 `accessibilityLabel`을 쓴다(누르지 않는 카드는 안의 글이 읽힘).
- 2026-12-09 M10-T3: 지금 `ChallengeCard.tsx`는 상세로 가는 `Pressable`(29행)과 [기록하기] `AppButton`(63행)이 나란히 있다. `Card`에 `onPress`를 주면 안의 버튼에 화면 낭독기가 닿지 못하므로(`components/ui.tsx` `Card` 주석), 겉 틀은 `onPress` 없는 `Card`·`TintPanel`로 두고 두 누름 칸을 지금처럼 나란히 둔다.
- 2026-12-10 M10-T4, M10-T7: `ChallengeIconBadge({ icon, onTint })`(`@/src/features/challenges`)가 생겼다. 틴트 바탕 48pt 칸에 이모지, 장식이라 화면 낭독기에서 숨김, `onTint`면 흰 바탕(옅은 파랑 면 위에서 묻히지 않게). 내 기록 캘린더 등에서 아이콘 칸이 필요하면 재사용.
- 2026-12-10 M10-T4, M10-T6, M10-T7: `lightColors.accent`와 `text` 값이 같아도(#192C48) `TintPanel` 위 글자는 `textPairs`에 있는 역할(`text`·`textMuted`)로 쓴다. accent·tintBlue 조합은 목록에 없다.
- 2026-12-10 M10-T4, M10-T7: 화면 렌더 안에서 `cardView` 같은 계산을 직접 부르면 React Compiler 린트 오류가 난다. 카드 뷰 계산은 자식 컴포넌트(`app/(tabs)/index.tsx`의 `CardItem`)로 옮겼다.
- 2026-12-10 M10-T7: `FadeInUp index`에는 상한이 없다(80ms×index). FlatList 뒤쪽 행이 오래 비어 보이지 않게 부르는 쪽에서 `Math.min(index, 5)`처럼 상한을 둔다(`app/(tabs)/index.tsx`의 `STAGGER_MAX`).
- 2026-12-10 M10-T4: 챌린지 상세의 멤버 하루 목록(`MemberDayList`, `src/features/reel`)은 T4 Files라 T3에서 손대지 않았다. 흰 `Card` 행으로 바꾸는 것은 T4 몫.

## 결정 기록
- 2026-12-09 plan-security review M10: ★ 3건 반영(끌기 응답기 위치와 MessageList 테스트, 활동 소식 썸네일 안 더함, 캡처는 테스트 계정·시드 그룹만). 진동은 넣지 않음. 사람이 결정할 것·다음 단계로 넘길 것 없음.
- 2026-12-09 plan-security review M10 T3: ★ 보완 없음. 기존 행 3건(남의 내 제목, 꺼진 랭킹, 고치기 권한)을 표에 더함. 사람이 결정할 것·다음 단계로 넘길 것 없음.
- 2026-12-09 (사람) 범위 C안(화면 구성까지), 캐릭터 없음, 앱 전체, 톤·여백·움직임 시안 1 승인, 글꼴 Wanted Sans, 채팅 인스타그램 DM형 + 끌어서 답장, 입력창 쓰는 중 모양 안 바꿈, 채팅 구현 전 DM 이미지 조사, 로고는 `assets/brand`, 순서 A(토큰 → 조각 → 화면 → 로고), 시안의 새 정보(요약 면·기간 그래프)는 만들지 않음. 설계 `2026-12-09-brand-redesign-design.md`
- 2026-12-09 (설계 세션 판단, 승인 때 알림) 색 역할 값, 글씨 단계, 화면 옆 24, 떠 있는 탭 모두 글자, 새 네이티브 모듈 없음, 챌린지 카드 기록 버튼은 글자 있는 남색 알약, 글자판도 Wanted Sans, M7·M8·M9 코드 Task 뒤 화면 Task 시작.
- 2026-12-09 (계획 판단) 글꼴은 세 굵기, `caption`(500)은 Regular 파일로 그린다. 묶음 간격 `RUN_GAP_MS` 5분, 끌기 문턱 56pt·최대 72pt. 채팅 시각은 묶음 끝에 보인다(묶음 안 메시지는 5분 안이라 시각 정보가 사실상 같고, 접근성 레이블은 메시지마다 그대로). Task 5(기준 문서)를 Task 6 앞에 따로 두어 사람 머지를 기다리는 동안 다른 화면 Task가 진행되게 함.

- 2026-12-09 plan-cascade(#316): 반영할 변화 없음(M8 참여 상한, theme·글꼴 파일을 건드리지 않음). ADR-0040이 쓰였으므로 M10-T1의 새 ADR은 그때 다음 빈 번호(지금 0041)를 쓴다. 근거: `docs/design-docs/decisions/`
- 2026-12-09 plan-cascade(in): #309·#310·#311·#312는 계획을 쓸 때 이미 머지돼 있었다. #309가 `src/features/chat/Composer.tsx`를 바꿨으므로 M10-T1 Step 5에서 `TextInput` 글꼴을 고칠 때 지금 코드를 기준으로 한다. 열린 `fix-in:M10` 이슈 없음.

- 2026-12-09 plan-security review M10 T1: ★ 없음. 기존 대응 1행(글꼴 대기와 로그인 판정) 더함. 사람이 결정할 것·다음 단계로 넘길 것 없음.
- 2026-12-09 (작업자 판단, 계획 규칙 "명도만 바꾼다") M10-T1: `textMuted`는 남색 62% 상당 `#707C8E`(바탕 3.84)에서 명도만 낮춘 `#5C6674`, `record`는 로고 코랄 `#F0603F`(흰 글자 3.26, 바탕 2.96)에서 명도만 낮춘 `#DE3711`. `border`는 시작 값이 없어 `#DDDBD4`. ADR-0041.
- 2026-12-09 (작업자 판단) M10-T1: `typography.test.ts` SOC-R8 테스트의 `fontWeight` 단언은 인터페이스가 바뀌어 같은 강도의 `fontFamily` 단언으로 바꿨다. `spacing.test.ts`의 모서리 단계 수는 4에서 6으로. `textPairs` 포함 확인 테스트 이름은 계획에 없어 `M10: textPairs에 브랜드·틴트·보조 글 조합이 들어 있음`, `M10: accentSoft는 tintBlue와 같은 값`을 더했다.
- 2026-12-09 (작업자 판단) M10-T1: 구현은 작업자가 직접 하고 독립 리뷰 서브에이전트 하나로 검토했다(치명 없음, `border` ADR 누락 1건 반영).
- 2026-12-09 plan-cascade(#320): M10-T5에 반영할 변화 없음(이 단계 M10-T1 자체, 인계 기록 이미 있음). 설계 7장 색 이름 `surfaceMuted`·`brand`가 `src/lib/theme/colors.ts:61,68`에 그대로 있음. 열린 `fix-in:M10` 이슈 없음. 근거: PR #320
- 2026-12-09 plan-security review M10 T5: ★ 없음. 기존 대응 1행(새 기준 문장이 끌기 범위를 길게 누르기와 같게 묶음) 더함. 조사 문서는 이미지 없이 공개 자료 출처 링크만(기존 행). 사람이 결정할 것·다음 단계로 넘길 것 없음.
- 2026-12-09 (작업자 판단) M10-T5: 보안 확인 `미룸` 후속 이슈 #321은 `fix-in:M10`으로 만들었다. M10이 진행 중이지만 검증 테스트를 만들 M10-T6이 아직 시작 전이라, T6 작업자가 plan-cascade in 모드로 받는다.
- 2026-12-09 plan-cascade(#320): M10-T2가 받는 토큰 이름(`radius.card`·`radius.panel`·`radius.pill`, `space.lg`·`space.xl`, `tintBlue`·`tintCoral`·`tintSun`, `motion.staggerMs`·`motion.pressScale`, `shadow`)이 코드와 같아 고칠 것 없음. 열린 `fix-in:M10` 이슈 없음, 게이트 이슈 #317~#319는 열려 있음. 근거: `src/lib/theme/index.ts`
- 2026-12-09 plan-security review M10 T2: ★ 없음. 기존 대응 2행(아바타 주소, 탭 라우트 그대로) 더함. 사람이 결정할 것·다음 단계로 넘길 것 없음.
- 2026-12-09 (작업자 판단) M10-T2: 하단 탭은 화면 위에 겹쳐 띄우지 않고 탭 바 자리(바탕 `background`) 안에 흰 알약을 그려 떠 보이게 했다(`tabBarBackground`). 목록 끝이 가려지지 않으므로 Step 3의 "목록 아래 여백 조각"은 필요 없어 만들지 않았다. 계획의 목적(가려지지 않게)을 같은 결과로 지키는 구현 방법 선택이다.
- 2026-12-09 (작업자 판단) M10-T2: `tabBarHeight`는 화면 아래에서 탭 바가 차지하는 전체 높이(위 틈 8 + 알약 + 아래 틈 8 + 안전 영역)를 돌려준다. 알약 높이는 `tabBarPillHeight`, 칸 높이는 `tabItemHeight`로 따로 내보낸다. 기본 탭 칸은 내용을 위로 붙여서 `tabBarButton`을 가운데 정렬한 `PressScale`로 바꿨다(역할·선택 상태·레이블은 그대로 넘김).
- 2026-12-09 (작업자 판단) M10-T2: Files에 있던 `components/fill-bar.tsx`(이미 `radius.pill` 막대)와 `components/avatar.tsx`(이미 동그라미, `accentSoft`=`tintBlue`)는 바꿀 것이 없어 그대로 뒀다. `components/state.tsx`는 뼈대 줄 모서리만 `radius.pill`로.
- 2026-12-09 (작업자 판단) M10-T2: 구현은 작업자가 직접 하고 독립 리뷰 서브에이전트 하나로 검토했다(치명 없음. 고른 칸 첫 위치, 아이콘 칸 높이 28→24, 가로 배치, 가로 노치 여백, 머리 제목 쏠림을 반영).
- 2026-12-09 plan-cascade(#323): T3 이후 Task가 쓰는 이름(`CircleButton`·`Card`·`TintPanel`·`ScreenHeader`·`SegmentedControl`(`@/components/ui`), `PressScale`·`FadeInUp`·`useReduceMotion`(`@/components/motion`), `motion.overshoot`·`motion.staggerMs`, `FillBar`, `BackButton`)이 코드와 같아 이름은 고칠 것 없음. 카드 안 누름 칸 배치를 알게 된 것에 더함. 근거: `components/ui.tsx:179-330`, `components/motion.tsx:84-140`, `src/lib/theme/motion.ts`
- 2026-12-09 plan-cascade(#321): Task 6 Step 1에 넣음(테스트 두 개는 이미 Step 1에 있어 report M10 T6 재판정과 `Closes #321`만 더함). `## 반영하지 않은 제안과 이유`의 #321 줄(M10-T2 때 판단)은 지움. 게이트 이슈 #317~#319는 열려 있어 표 그대로.
- 2026-12-10 조정자 결정(M10-T3-캡처): Step 5 에뮬레이터 전후 캡처는 M10-T9로 넘김(로컬 DB 없음, 실제 사용자 정보 노출 위험). M10-T9 Step 1에서 챌린지 탭·상세·랭킹·만들기·고치기도 기본·큰 글씨로 찍는다.
- 2026-12-10 (작업자 판단) M10-T3: 카드 안 형식 칩은 보이는 글(`인증형` 등, 기존 문구 재사용)이고 화면 낭독기는 카드 누름 칸 레이블(`openLabel`)을 그대로 읽는다(레이블 문구를 바꾸지 않으려고). 맨 위 큰 카드는 지금 정렬·필터의 첫 카드(`visible[0]`)를 `featured`로 그린다.
- 2026-12-10 (작업자 판단) M10-T3: 챌린지 탭 머리 설정 버튼은 계획대로 `CircleButton`(보이는 "설정" 글자 없음, 레이블 "설정 열기" 그대로). 만들기·고치기 모달의 [닫기]는 계획 Step 4에 없어 글자 있는 알약 버튼 그대로 둠.
- 2026-12-10 (작업자 판단) M10-T3: 구현은 서브에이전트 하나, 리뷰는 독립 서브에이전트 하나(치명 없음. 큰 카드 올리는 중 글자색, 아이콘 칸이 면에 묻힘, 나타남 늦춤 상한, 닫기 글자 빠짐, 아이콘 없음 단언 약함을 반영).

## 막힌 것 / 물을 것
- 남은 게이트 #317, #318, #319(M10-T10, 이 Task들을 시작하려면 필요 없음)
- 후속 #321(M10-T6)

## 반영하지 않은 제안과 이유
- #321 — 이번 Task(M10-T3) 범위 밖. Task 6 Step 1에 넣었고 M10-T6 PR에서 Closes #321로 닫음
