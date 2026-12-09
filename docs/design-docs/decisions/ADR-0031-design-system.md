# ADR-0031: 디자인 시스템은 StyleSheet 토큰(src/lib/theme), Ionicons 한 세트, 시스템 글꼴

- 상태: 확정, 일부 대체됨: [ADR-0041](ADR-0041-design-system-v2.md)(색 값, 글꼴, 글씨 단계, 모서리·여백) · 날짜: 2026-12-02 · 관련: M6-T2, 설계 `docs/superpowers/specs/2026-12-01-redesign-design.md` 7·11장, 리뷰 `docs/design-docs/redesign-review.md`(R-02, R-06, R-07, R-10, R-11, R-13), [MOBILE-DESIGN.md](../../../MOBILE-DESIGN.md)

## 맥락
M6는 앱 전체를 다시 그린다. 지금 토큰은 `components/ui.tsx`의 색 9개뿐이고, 글씨 크기 15가지, 모서리 13가지, 화면 옆 여백 두 가지가 화면마다 숫자로 들어 있다(R-06, R-07, R-13). 파란색 하나가 모든 강조에 쓰여 무엇이 중요한지 구분되지 않고(R-11), 아이콘 세트가 없어 버튼이 모두 글자다(R-02). 51개 파일이 `components/ui.tsx`의 `colors`·`AppText`를 가져다 쓴다.

## 결정
1. **스타일은 `StyleSheet`를 유지한다.** NativeWind로 옮기지 않는다.
2. **토큰은 `src/lib/theme/`에 둔다.** 색 역할(`colors.ts`), 대비 계산(`contrast.ts`), 글씨 단계 6개(`typography.ts`), 간격·모서리·터치·컨트롤·그림자(`spacing.ts`), 한곳 내보내기(`index.ts`). 순수 TS라 Jest로 글자 대비 4.5:1, 글씨 최종 2.0배 상한, 4의 배수 간격, 터치 44pt를 테스트한다.
3. **`components/ui.tsx`의 export 이름과 키는 그대로 둔다.** `colors`의 옛 키(`bg`, `primary` 등)는 토큰 역할에서 값을 채운다. `AppText`에 `variant` prop을 더하되 `size`·`weight`도 계속 동작하고, `maxFontSizeMultiplier`는 지금처럼 호출자가 덮지 못한다.
4. **다크 모드는 역할만 준비한다.** `ColorRoles` 타입과 `lightColors`만 두고 `darkColors`는 만들지 않는다(출시 안 함).
5. **아이콘은 `@expo/vector-icons`의 Ionicons 한 세트(MIT)만 쓴다.** `components/icon.tsx`의 `IconName` 유니언으로 앱에서 쓰는 이름만 열고, 레이블이 없으면 장식으로 숨긴다. 이모지는 UI 아이콘으로 쓰지 않는다(챌린지 아이콘은 사용자 콘텐츠라 예외).
6. **글꼴은 시스템 글꼴을 쓴다.** 글꼴 파일과 라이선스 파일을 넣지 않는다.
7. **색:** 따뜻한 종이색 바탕, 짙은 초록 `accent`, 쌓인 기록 `fill`, 촬영 버튼 전용 빨강 `record`. 값은 MOBILE-DESIGN.md 5장에 있다.

## 이유
- `StyleSheet` 유지: 51개 파일을 다시 써도 얻는 게 적고, 빌드 설정(babel, metro)을 바꾸는 위험이 없다.
- `src/lib/` 아래에 두면 기존 Jest 커버리지 대상(`src/lib/**/*.ts`)에 들어가 토큰 규칙이 기계로 지켜진다(core-beliefs 14).
- export 유지: 화면을 한꺼번에 고치지 않아도 되고, M6-T3~T9가 화면 단위로 옮길 수 있다.
- Ionicons: Expo에 맞춘 패키지라 새 네이티브 모듈 없이(dev client 다시 빌드 없이) 쓰고, outline과 채운 모양이 짝으로 있어 선택 상태를 표현하기 쉽다.
- 시스템 글꼴: 한국어 글꼴 파일은 수 MB라 앱 크기와 불러오기 전 깜빡임이 늘고, 시스템 글꼴이 OS 글씨 크기·접근성과 가장 잘 맞는다.
- 색을 두 의미(초록은 쌓임·진행, 빨강은 기록)로 나눠 두 중심(쌓인 기록, 빠른 기록)이 먼저 보이게 한다.

## 대안
- **NativeWind:** 클래스 이름으로 빠르게 쓸 수 있지만 51개 파일 이전과 빌드 설정 변경이 필요해 택하지 않았다.
- **커스텀 글꼴(OFL 한국어 글꼴):** 개성은 생기지만 크기와 불러오기 비용이 커서 택하지 않았다.
- **여러 아이콘 세트 섞기:** 선 굵기와 모양이 섞여 통일감이 깨져 택하지 않았다.
- **`darkColors`까지 만들기:** 출시하지 않는 색을 대비 테스트까지 맞추는 비용만 들어 미뤘다.

## 결과
- `colors.bg`가 흰색에서 종이색(#F7F5F0)으로, `colors.primary`가 파랑에서 짙은 초록으로 바뀌어 아직 옮기지 않은 화면도 새 색으로 보인다. 화면 구조는 M6-T3~T9에서 바꾼다.
- 화면에 남은 hex·숫자 직접 쓰기를 막는 lint 규칙은 품질 설정이라 M6 마지막에 따로 PR로 켠다(설계 7장).
