# MOBILE-DESIGN

부팅 앱의 디자인 시스템 기록이다. M6 리디자인의 모든 화면 작업은 이 문서와 `src/lib/theme/` 토큰을 따른다. 결정 이유는 [ADR-0031](docs/design-docs/decisions/ADR-0031-design-system.md), 리뷰는 [redesign-review.md](docs/design-docs/redesign-review.md), 설계는 `docs/superpowers/specs/2026-12-01-redesign-design.md`에 있다.

## 1. 읽기 방식(App Read)
- **누가:** 떨어져 사는 가족·친구·애인. 전 연령(core-beliefs 4)이라 글씨가 크고 누를 곳이 넓어야 한다.
- **언제:** 하루에 몇 번, 짧게 연다. 열면 바로 찍고 닫는다.
- **무엇을 먼저 보나:** 두 중심(설계 2장)이 모든 판단의 첫 기준이다.
  1. 쌓인 기록을 한눈에 느끼게 한다. 숫자보다 채워진 칸·막대가 먼저 보인다.
  2. 기록하는 행위를 빠르게 반복하게 한다. 앱을 열면 기록 버튼이 가장 먼저 보인다.
- **분위기:** 로고 색: 따뜻한 밝은 바탕 위 남색 잉크와 파랑, 코랄은 촬영만. 주 버튼·고른 탭은 남색 잉크(`accent`), 쌓인 양·내 말풍선·보내기는 로고 파랑(`brand`·`fill`), 큰 묶음은 옅은 틴트 면(파랑·코랄·노랑)으로 나눈다. 노란 반짝임(`sparkle`)은 아주 작은 그래픽 포인트에만 쓴다(ADR-0041).
- **반목표:** 보라 그라데이션, 흰 카드 더미, 이모지 UI 아이콘, 인사말·느낌표 문구, 안내용 팝업(설계 5장), 참고 디자인·인스타그램 베끼기(그라데이션 말풍선, 아이콘, 이름, 고유 글꼴을 가져오지 않음, core-beliefs 5).

## 2. 다이얼
| 다이얼 | 지금(리뷰 6장) | 목표 | 이유 |
|---|---|---|---|
| 표현 | 3 | 5 | 색 역할을 나눠 기록 버튼과 채움만 강하게 보이게 한다. 장식은 더하지 않는다 |
| 움직임 | 1 | 3 | 눌림 반응과 상태 변화만 넣는다(M6-T3). 화려한 전환은 넣지 않는다 |
| 밀도 | 3 | 3 | 전 연령 대상이라 큰 버튼과 넓은 여백을 유지한다 |

플랫폼 자세는 지금처럼 한 가지 모양으로 통일(unified-brand)한다.

## 3. 토큰 위치
| 무엇 | 파일 | 내보내는 것 |
|---|---|---|
| 색 역할 | `src/lib/theme/colors.ts` | `ColorRoles`, `lightColors`, `textPairs` |
| 대비 계산 | `src/lib/theme/contrast.ts` | `contrastRatio` |
| 글씨 단계 | `src/lib/theme/typography.ts` | `TextVariant`, `typeScale`, `textVariantStyle`(`fontFamily` 포함) |
| 글꼴 | `src/lib/theme/fonts.ts` | `BRAND_FONT`, `brandFontAssets`, `resolveFont`, `fontsReady` |
| 움직임 | `src/lib/theme/motion.ts` | `motion`, `motionDuration` |
| 간격·모서리·터치·컨트롤·그림자 | `src/lib/theme/spacing.ts` | `space`, `radius`, `touch`, `control`, `shadow` |
| 한곳에서 가져오기 | `src/lib/theme/index.ts` | 위 모두 |
| 공용 조각 | `components/ui.tsx` | `colors`(옛 키 유지), `AppText`(`variant` 추가), `AppButton`, `InitialAvatar` |
| 아이콘 | `components/icon.tsx` | `IconName`, `Icon` |

스타일은 `StyleSheet`로 쓴다(NativeWind 안 씀). 화면은 hex, 글씨 크기, 간격 숫자를 직접 쓰지 않고 토큰을 쓴다. 기존 화면은 M6-T3~T9에서 옮긴다.

### 글씨 단계
| variant | 크기 | 줄 높이 | 굵기 | 쓰임 |
|---|---|---|---|---|
| `display` | 34 | 42 | 700 | 탭 첫 화면 큰 제목, 쌓인 양을 크게 보여 주는 숫자 |
| `title` | 24 | 32 | 700 | 화면 제목 |
| `heading` | 18 | 24 | 700 | 묶음 제목 |
| `body` | 17 | 25 | 400 | 본문(지금 기본 16보다 조금 크게) |
| `label` | 16 | 22 | 600 | 버튼·칩 글자 |
| `caption` | 14 | 20 | 500 | 보조 정보, 날짜(Regular 파일로 그림) |

굵기는 글꼴 이름으로 정한다(`resolveFont`: 400·500 → Regular, 600 → SemiBold, 700 → Bold, `fontWeight`는 `'normal'`). `AppText`를 거치지 않는 입력창은 `resolveFont('400')`을 직접 스타일에 넣는다.

모든 단계는 큰 글씨 모드 배율(1.3)을 곱하고, OS 배율과 곱한 최종 크기는 2.0배를 넘지 않는다(SOC-R8, `textVariantStyle`). 화면마다 다른 15가지 크기를 6단계로 줄인다(R-07).

### 간격·모서리
- `space`: 4, 8, 12, 16, 24, 32, 48(모두 4의 배수). 화면 옆 여백은 `space.screen`(24) 하나로 통일한다(R-06, ADR-0041). 카드 사이 8 또는 12, 묶음 사이 28, 카드 안 16~24.
- `radius`: `sm` 8, `md` 12, `lg` 20(안쪽 조각), `card` 28(카드), `panel` 32(큰 면), `pill` 999(버튼·칩·입력). R-13의 4단계에 카드·큰 면 두 단계를 더했다(ADR-0041).
- 움직임(`motion`): 눌림 0.97배(180ms), 튀어 오르는 곡선 `cubic-bezier(.32,1.28,.52,1)`(500ms), 나타남은 투명도 + 아래 8pt에서 올라옴(300ms, 차례 지연 80ms). OS '동작 줄이기'가 켜져 있으면 `motionDuration`이 0을 돌려줘 바로 바뀐다.
- `touch.min` 44, `control.buttonHeight` 56, `control.recordButton` 88(안쪽 72), `control.iconSize` 24.
- `shadow.card`는 아주 옅게(Android elevation 1), `shadow.raised`는 떠 있는 기록 버튼과 시트용(elevation 6). 묶음 구분은 테두리 상자보다 면 색(`surface`, `surfaceMuted`)과 여백으로 한다(R-12).

## 4. 두 중심을 표현하는 방법
1. **쌓인 기록:** `fill`(로고 파랑) 채움과 `track`(빈 칸) 대비로 날짜 칸, 진행 막대, 썸네일 띠를 그린다. 일부만 찬 칸은 `accentSoft`. 쌓인 양은 숫자(`N%`, `₩N`)보다 채움이 먼저 보이게 배치하고, 숫자는 `caption`이나 `label`로 곁에 둔다. `fill` 위에는 글자를 두지 않는다(그래픽 색).
   - **활동 소식 카드(채팅):** 눌러 여는 기록 소식·챌린지 안내는 흰 면(`surface`, `radius.md`) 카드 왼쪽에 `fill` 세로 띠(글자 없음)와 `accentSoft` 동그라미 아이콘(장식, 낭독기에서 숨김)을 두고 본문 `body`·시간 `caption`, 오른쪽 `forward`로 그린다. 열 수 없는 안내(입장·나가기)는 가운데 `surfaceMuted` 알약 안 `caption`(`src/features/chat/SystemMessage.tsx`).
2. **빠른 기록:** 촬영 버튼은 `record`(짙은 코랄) 하나만 쓰고 크기는 `control.recordButton` 88pt로 한 손 엄지가 닿게 한다. 다른 버튼은 `record` 색을 쓰지 않아서 기록 버튼이 가장 먼저 보인다. 주 버튼(`accent`)은 높이 56pt.

## 5. 색 역할과 다크 모드 준비
| 역할 | 값 | 쓰임 |
|---|---|---|
| `background` | #F5F4F0 | 화면 바탕(따뜻한 밝은 바탕) |
| `surface` | #FFFFFF | 카드·시트·채팅 바탕 |
| `surfaceMuted` | #EFEEEA | 눌린 면, 상대 말풍선, 입력창 바탕 |
| `text` | #192C48 | 본문(로고 글자 남색) |
| `textMuted` | #5C6674 | 보조 글(남색 62% 상당에서 4.5:1이 되게 명도를 낮춤) |
| `accent` | #192C48 | 주 버튼·고른 탭·선택 상태(남색 잉크) |
| `onAccent` | #FFFFFF | accent 위 글자 |
| `brand` | #2F6FED | 로고 파랑: 내 말풍선, 보내기, 진행 채움. 글자로는 `surface` 위에만 |
| `onBrand` | #FFFFFF | brand 위 글자(4.55:1) |
| `accentSoft` | #DCE6FC | 옛 이름, `tintBlue`와 같은 값 |
| `tintBlue`, `tintCoral`, `tintSun` | #DCE6FC, #FFDCD2, #FFEDB8 | 큰 묶음 면, 아바타 바탕, 일부 채운 칸 |
| `sparkle` | #FFC72C | 노란 반짝임. 아주 작은 그래픽 포인트, 글자에 쓰지 않음 |
| `fill` | #2F6FED | 쌓인 기록 채움(그래픽) |
| `track` | #E7E5DF | 빈 진행 막대·빈 날짜 칸 |
| `record` | #DE3711 | 촬영 화면 셔터 전용(로고 코랄 #F0603F를 흰 글자 4.5:1·바탕 3:1이 되게 짙게) |
| `onRecord` | #FFFFFF | record 위 글자·아이콘 |
| `border` | #DDDBD4 | 구분선(장식) |
| `danger` | #B42318 | 오류 글·삭제(`record`보다 더 붉고 짙게 둠) |
| `onDanger` | #FFFFFF | danger 위 글자 |
| `success` | #2F6B2A | 완료 표시 글 |
| `kakao`, `kakaoText` | #FEE500, #191919 | 카카오 로그인 가이드 색(바꾸지 않음) |

- **고른 이유:** 로고(파랑·코랄 친구, 노란 반짝임, 남색 글자)에서 색을 뽑았다(ADR-0041). 잉크색(남색)으로 주 버튼과 글을 차분하게 두고, 파랑은 쌓인 양과 내 것, 코랄은 촬영 하나에만 써서 의미가 섞이지 않게 했다. M6의 "강조를 두 의미로 나눔"(R-11)은 그대로다.
- **대비:** 글자로 쓰는 조합은 `textPairs`에 모두 적고 테스트가 4.5:1 이상을 확인한다. 목록에 없는 조합에는 글자를 두지 않는다. `fill`·`record`·`brand`는 그래픽으로 `background`·`surface` 대비 3:1 이상을 확인한다.
- **다크 모드:** 역할 구조(`ColorRoles`)만 준비하고 출시하지 않는다(설계 7장). 낼 때는 같은 타입의 `darkColors`와 그 대비 테스트를 더한다. 화면이 역할 이름만 쓰면 화면 코드는 바꾸지 않아도 된다.

## 6. 아이콘 세트와 라이선스
- **세트:** `@expo/vector-icons`의 Ionicons 하나만 쓴다. 라이선스는 MIT(Ionicons, `@expo/vector-icons` 모두). 글꼴 파일 기반이라 새 네이티브 모듈이 없고 dev client를 다시 빌드하지 않아도 된다.
- **고른 이유:** outline과 채운 모양이 짝으로 있어 선택 상태(하단 탭 등)를 같은 모양으로 바꿀 수 있고, iOS와 Android 어디서도 어색하지 않은 중립적인 선 굵기다.
- **쓰는 법:** `components/icon.tsx`의 `Icon`과 `IconName`만 쓴다. 새 아이콘이 필요하면 `IconName`에 이름을 더한다(Ionicons에 있는 글리프인지 확인). 기본은 outline, `filled`면 채운 모양.
- **접근성:** 버튼 안 아이콘은 장식이다(레이블은 버튼에 단다). 아이콘만 있는 버튼도 버튼에 `accessibilityLabel`을 단다. 아이콘 자체가 뜻을 전할 때만 `Icon`에 `accessibilityLabel`을 준다. 레이블이 없으면 화면 낭독기가 건너뛴다.
- **이모지:** UI 아이콘으로 쓰지 않는다. 챌린지 아이콘(`challenges.icon`)은 사용자가 고른 콘텐츠라 예외다. 글자 `✓` 같은 기호도 아이콘으로 바꾼다(R-26).
- 하단 탭 아이콘은 M6-T3에서 붙였다(`app/(tabs)/_layout.tsx`).

## 7. 글꼴과 라이선스
- **Wanted Sans**(1.0.3, SIL OFL 1.1) Regular·SemiBold·Bold 세 파일을 `assets/fonts/`에 넣었다. 출처·버전은 `assets/fonts/README.txt`, 라이선스 원문은 `WantedSans-OFL.txt`. 이모지는 지금처럼 `NotoColorEmoji`로 그린다.
- **고른 이유:** 사용자가 골랐다(글꼴 12가지 비교 시안). 둥근 로고 글자와 어울리는 기하형이고, 진행 수치·시각 같은 숫자가 또렷하다.
- **불러오기:** `app/_layout.tsx`가 앱 시작 때 `expo-font`의 `useFonts(brandFontAssets)`로 불러오고, 그동안은 시작 화면(로딩)만 보인다. 불러오기가 실패하면 시스템 글꼴로 계속한다(`fontsReady`). `app.config.ts`의 `expo-font` 플러그인 목록에는 넣지 않아 네이티브 다시 빌드가 없다.
- 파일 세 개가 약 7MB라 앱 크기가 그만큼 는다. 굵기를 더 넣지 않는다.

## 8. Nav Read
리디자인은 내비게이션 구조를 바꾸지 않는다(설계 5장 비목표). 지금 구조는 [redesign-review.md 6장](docs/design-docs/redesign-review.md)의 Nav Read 그대로다.
```
NAV READ (M6 목표, 구조는 지금과 같음)
tabs (3): 챌린지 · 그룹 · 내 기록   (아이콘: challenges · groups · myRecords, M6-T3)
modals: 기록(record), 설정, 만들기·고치기 화면들
back: 공용 머리의 왼쪽 위 back 아이콘으로 통일(M6-T3, R-01)
max taps: 기록 시작 2 이내(core-beliefs 16)
```
탭 아이콘 외 흐름 변경(N-1, P-1~P-5)은 결정 이슈 #207에서 정한다.

## 9. 팝업 대신 화면 안 안내
- 시스템 팝업(`Alert.alert`)은 되돌릴 수 없는 일(삭제, 나가기, 내보내기)의 확인에만 쓴다.
- 결과 안내와 고르기 메뉴는 화면 안에서 한다: 입력 아래 안내 줄, 화면 위쪽의 짧은 안내 띠, 바텀 시트.
- 오류 안내는 무엇을 하면 되는지 함께 적고(conventions 에러 처리), 화면 낭독기가 읽도록 `accessibilityLiveRegion`을 쓴다.

## 10. 문구 말투
규칙과 결정 이유는 [ADR-0037](docs/design-docs/decisions/ADR-0037-copy-tone.md), 문구 표는 [redesign-copy.md](docs/design-docs/redesign-copy.md)에 있다.
- 쉬운 한국어, "~해요" 체. 한 문장은 짧게 쓴다.
- 인사말, 느낌표, 줄표(em dash)를 쓰지 않는다.
- 같은 뜻은 같은 말로 쓴다(용어집 `docs/product/glossary.md`). 날짜와 형식 이름도 한 가지로 쓴다.
- 예시는 자리 표시로만 적는다: "그룹 이름", "₩N 남았어요", "N% 채웠어요".
- 실제 문구 교체는 문구 결정(#206)대로 M6-T10에서 반영했다([ADR-0037](docs/design-docs/decisions/ADR-0037-copy-tone.md)). 이 문서는 문구 파일(`strings.ts`, `errors.ts`)을 바꾸지 않는다.

## 11. 마감 상태 (M6-T13, 2026-12-04)
- 회귀 리뷰 점수: Design B(평균 3.50, 높음 하나가 열려 있어 상한), AI Slop A. T1은 B·A-. 자세한 표는 [redesign-review.md 10장](docs/design-docs/redesign-review.md).
- 두 중심: 쌓인 기록 5 → 12/21점, 기록 완료까지 4 → 3번(촬영 시작까지 2번 그대로).
- 남은 문제: Android에서 키보드가 입력줄을 가림(N-01, 높음), 큰 글씨에서 한국어 단어 중간 줄바꿈(N-02). 챌린지 상세 내 통계와 랭킹은 아직 숫자가 먼저 보인다.
