# ADR-0041: 디자인 시스템 v2 - 로고 색, Wanted Sans, 모서리·여백, 움직임

- 상태: 제안(사람 승인 PR 머지로 확정) · 날짜: 2026-12-09 · 관련: M10-T1, 설계 `docs/superpowers/specs/2026-12-09-brand-redesign-design.md`(승인 2026-12-09), 계획 `docs/superpowers/plans/2026-12-09-m10-brand-redesign.md` Task 1, [ADR-0031](ADR-0031-design-system.md)(일부 대체), [MOBILE-DESIGN.md](../../../MOBILE-DESIGN.md)

## 맥락
로고가 생겼다(`assets/brand/`, PR #310): 파란 친구와 코랄 친구, 노란 반짝임, 남색 글자 "부팅". 지금 토큰(ADR-0031)은 짙은 초록과 빨강, 시스템 글꼴이라 로고와 맞지 않는다. 사용자가 시안으로 톤·여백·움직임과 글꼴 Wanted Sans를 골랐다(2026-12-09).

## 결정
1. **색은 로고에서 뽑는다.** `text`·`accent`는 남색 `#192C48`, 새 역할 `brand`(로고 파랑 `#2F6FED`)·`onBrand`·`sparkle`(`#FFC72C`, 글자에 쓰지 않음)·틴트 3개(`tintBlue`·`tintCoral`·`tintSun`)를 더한다. 기존 역할은 빼지 않고 `accentSoft`는 `tintBlue`와 같은 값으로 둔다. 시작 값이 대비 기준을 못 넘으면 같은 색상에서 명도만 바꾼다: `textMuted`는 `#5C6674`(남색 62% 상당 `#707C8E`는 4.5:1 미만), `record`는 `#DE3711`(로고 코랄 `#F0603F`는 흰 글자 3.26:1, 바탕 2.96:1). `record`는 촬영 화면 셔터에만 쓴다. 계획에 시작 값이 없던 `border`는 새 바탕에 맞춰 `#DDDBD4`(장식, 대비 기준 없음)로 바꾼다. `danger`·`success`·`kakao`·`cameraColors`는 그대로.
2. **글꼴은 Wanted Sans(OFL 1.1) 세 굵기를 런타임에 불러온다.** Regular·SemiBold·Bold 정적 TTF(1.0.3)를 저장소에 넣고 `app/_layout.tsx`가 `expo-font`의 `useFonts`로 불러온다. `app.config.ts` 플러그인에 넣지 않아 네이티브 다시 빌드가 없다. 불러오는 동안은 시작 화면(로딩)이고, 실패하면 시스템 글꼴로 계속한다. 굵기는 글꼴 이름으로 정하고 `fontWeight`는 `'normal'`이다(Android는 굵기마다 글꼴 이름이 필요). 500은 Regular로 그린다. 이모지는 `NotoColorEmoji` 그대로.
3. **글씨 단계를 바꾼다.** `display` 34/42 700, `title` 24/32 700, `heading` 18/24 700, `body` 17/25 400, `label` 16/22 600, `caption` 14/20 500. 큰 글씨 모드 1.3배와 최종 2.0배 상한(SOC-R8)은 그대로.
4. **모서리·여백.** `radius`에 `card` 28·`panel` 32를 더하고(옛 키 유지), 버튼·칩·입력은 알약. 화면 옆 여백 `space.screen`은 20에서 24로. 간격은 계속 4의 배수.
5. **움직임 토큰.** 눌림 0.97배·180ms, 튀어 오르는 곡선 `cubic-bezier(.32,1.28,.52,1)`·500ms, 나타남 아래 8pt·300ms·차례 지연 80ms(`src/lib/theme/motion.ts`). OS '동작 줄이기'면 길이 0.
6. **끌어서 답장은 이 ADR이 아니라 별도 기준으로 정한다.** 채팅 DM형과 끌어서 답장(CHAT-R19)의 동작 기준은 계획 Task 5(기준 문서)에서 다룬다. 이 ADR은 시각 토큰만 다룬다.

## 대안
- 시스템 글꼴 유지(ADR-0031 7장): 앱 크기는 작지만 로고와 톤이 맞지 않고 사용자가 Wanted Sans를 골랐다.
- 글꼴을 `expo-font` 플러그인으로 네이티브에 넣기: 깜빡임은 없지만 dev client·스토어 빌드를 다시 해야 하고 iOS는 Mac 빌드 게이트가 생긴다.
- 로고 코랄을 그대로 `record`에 쓰기: 바탕 대비 2.96:1로 그래픽 기준(3:1)을 못 넘는다.

## 결과
- 이 변경만 머지해도 모든 화면이 새 색·글꼴로 보인다. 화면 배치는 M10 Task 2~8에서 바꾼다.
- 앱 크기가 글꼴 파일만큼(약 7MB) 는다.
- `record`가 로고 코랄보다 짙은 붉은 코랄이 된다. `danger`(`#B42318`)는 더 짙고 붉게 남는다.
- 글자로 쓰는 `brand`는 `surface` 위에만 둔다(`background` 위 4.13:1).
