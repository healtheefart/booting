# MOBILE-DESIGN

부팅 앱의 디자인 시스템 기록이다. M6 리디자인의 모든 화면 작업은 이 문서와 `src/lib/theme/` 토큰을 따른다. 결정 이유는 [ADR-0031](docs/design-docs/decisions/ADR-0031-design-system.md), 리뷰는 [redesign-review.md](docs/design-docs/redesign-review.md), 설계는 `docs/superpowers/specs/2026-12-01-redesign-design.md`에 있다.

## 1. 읽기 방식(App Read)
- **누가:** 떨어져 사는 가족·친구·애인. 전 연령(core-beliefs 4)이라 글씨가 크고 누를 곳이 넓어야 한다.
- **언제:** 하루에 몇 번, 짧게 연다. 열면 바로 찍고 닫는다.
- **무엇을 먼저 보나:** 두 중심(설계 2장)이 모든 판단의 첫 기준이다.
  1. 쌓인 기록을 한눈에 느끼게 한다. 숫자보다 채워진 칸·막대가 먼저 보인다.
  2. 기록하는 행위를 빠르게 반복하게 한다. 앱을 열면 기록 버튼이 가장 먼저 보인다.
- **분위기:** 따뜻한 종이 위의 짙은 초록. 조용하고 차분하게 두고, 기록(빨간 촬영 버튼)과 쌓인 양(초록 채움)만 눈에 띄게 한다.
- **반목표:** 보라 그라데이션, 흰 카드 더미, 이모지 UI 아이콘, 인사말·느낌표 문구, 안내용 팝업(설계 5장).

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
| 글씨 단계 | `src/lib/theme/typography.ts` | `TextVariant`, `typeScale`, `textVariantStyle` |
| 간격·모서리·터치·컨트롤·그림자 | `src/lib/theme/spacing.ts` | `space`, `radius`, `touch`, `control`, `shadow` |
| 한곳에서 가져오기 | `src/lib/theme/index.ts` | 위 모두 |
| 공용 조각 | `components/ui.tsx` | `colors`(옛 키 유지), `AppText`(`variant` 추가), `AppButton`, `InitialAvatar` |
| 아이콘 | `components/icon.tsx` | `IconName`, `Icon` |

스타일은 `StyleSheet`로 쓴다(NativeWind 안 씀). 화면은 hex, 글씨 크기, 간격 숫자를 직접 쓰지 않고 토큰을 쓴다. 기존 화면은 M6-T3~T9에서 옮긴다.

### 글씨 단계
| variant | 크기 | 줄 높이 | 굵기 | 쓰임 |
|---|---|---|---|---|
| `display` | 32 | 40 | 700 | 쌓인 양을 크게 보여 주는 숫자(드물게) |
| `title` | 24 | 32 | 700 | 화면 제목 |
| `heading` | 20 | 28 | 600 | 묶음 제목 |
| `body` | 17 | 26 | 400 | 본문(지금 기본 16보다 조금 크게) |
| `label` | 16 | 22 | 600 | 버튼·칩 글자 |
| `caption` | 14 | 20 | 400 | 보조 정보, 날짜 |

모든 단계는 큰 글씨 모드 배율(1.3)을 곱하고, OS 배율과 곱한 최종 크기는 2.0배를 넘지 않는다(SOC-R8, `textVariantStyle`). 화면마다 다른 15가지 크기를 6단계로 줄인다(R-07).

### 간격·모서리
- `space`: 4, 8, 12, 16, 24, 32, 48(모두 4의 배수). 화면 옆 여백은 `space.screen`(20) 하나로 통일한다(R-06: 지금은 16과 24가 섞여 있다).
- `radius`: 8, 12, 20, 999(알약). 13가지를 4가지로 줄인다(R-13).
- `touch.min` 44, `control.buttonHeight` 56, `control.recordButton` 88(안쪽 72), `control.iconSize` 24.
- `shadow.card`는 아주 옅게(Android elevation 1), `shadow.raised`는 떠 있는 기록 버튼과 시트용(elevation 6). 묶음 구분은 테두리 상자보다 면 색(`surface`, `surfaceMuted`)과 여백으로 한다(R-12).

## 4. 두 중심을 표현하는 방법
1. **쌓인 기록:** `fill`(초록) 채움과 `track`(빈 칸) 대비로 날짜 칸, 진행 막대, 썸네일 띠를 그린다. 일부만 찬 칸은 `accentSoft`. 쌓인 양은 숫자(`N%`, `₩N`)보다 채움이 먼저 보이게 배치하고, 숫자는 `caption`이나 `label`로 곁에 둔다. `fill` 위에는 글자를 두지 않는다(대비 부족).
   - **활동 소식 카드(채팅):** 눌러 여는 기록 소식·챌린지 안내는 흰 면(`surface`, `radius.md`) 카드 왼쪽에 `fill` 세로 띠(글자 없음)와 `accentSoft` 동그라미 아이콘(장식, 낭독기에서 숨김)을 두고 본문 `body`·시간 `caption`, 오른쪽 `forward`로 그린다. 열 수 없는 안내(입장·나가기)는 가운데 `surfaceMuted` 알약 안 `caption`(`src/features/chat/SystemMessage.tsx`).
2. **빠른 기록:** 촬영 버튼은 `record`(빨강) 하나만 쓰고 크기는 `control.recordButton` 88pt로 한 손 엄지가 닿게 한다. 다른 버튼은 `record` 색을 쓰지 않아서 기록 버튼이 가장 먼저 보인다. 주 버튼(`accent`)은 높이 56pt.

## 5. 색 역할과 다크 모드 준비
| 역할 | 값 | 쓰임 |
|---|---|---|
| `background` | #F7F5F0 | 화면 바탕(따뜻한 종이색) |
| `surface` | #FFFFFF | 카드·시트 |
| `surfaceMuted` | #EDE9E1 | 눌린 면, 보조 면, 입력창 바탕 |
| `text` | #1C1E1B | 본문 |
| `textMuted` | #575B55 | 보조 글 |
| `accent` | #1F6B57 | 주 버튼·링크·선택 상태(짙은 초록) |
| `onAccent` | #FFFFFF | accent 위 글자 |
| `accentSoft` | #D7EAE2 | 선택 배경, 일부 채운 날짜 칸 |
| `fill` | #2E8A6E | 쌓인 기록 채움(그래픽 전용) |
| `track` | #E2DDD3 | 빈 진행 막대·빈 날짜 칸 |
| `record` | #D2381F | 촬영(기록) 버튼 |
| `onRecord` | #FFFFFF | record 위 글자·아이콘 |
| `border` | #D3CDC2 | 구분선(장식) |
| `danger` | #B42318 | 오류 글·삭제 |
| `onDanger` | #FFFFFF | danger 위 글자 |
| `success` | #2F6B2A | 완료 표시 글 |
| `kakao`, `kakaoText` | #FEE500, #191919 | 카카오 로그인 가이드 색(바꾸지 않음) |

- **고른 이유:** 지금은 파란색 하나가 주 버튼, 칩, 구분, 아바타에 모두 쓰여 무게가 같다(R-11). 강조를 초록(쌓임·진행)과 빨강(기록) 두 의미로 나눴다. 바탕을 순백 대신 따뜻한 종이색으로 둬서 흰 카드가 바탕과 구분되고 "흰 카드 더미"가 되지 않게 했다.
- **대비:** 글자로 쓰는 조합은 `textPairs`에 모두 적고 테스트가 4.5:1 이상을 확인한다. 목록에 없는 조합에는 글자를 두지 않는다. `fill`은 그래픽이라 배경 대비 3:1 이상만 확인한다.
- **다크 모드:** 역할 구조(`ColorRoles`)만 준비하고 출시하지 않는다(설계 7장). 낼 때는 같은 타입의 `darkColors`와 그 대비 테스트를 더한다. 화면이 역할 이름만 쓰면 화면 코드는 바꾸지 않아도 된다.

## 6. 아이콘 세트와 라이선스
- **세트:** `@expo/vector-icons`의 Ionicons 하나만 쓴다. 라이선스는 MIT(Ionicons, `@expo/vector-icons` 모두). 글꼴 파일 기반이라 새 네이티브 모듈이 없고 dev client를 다시 빌드하지 않아도 된다.
- **고른 이유:** outline과 채운 모양이 짝으로 있어 선택 상태(하단 탭 등)를 같은 모양으로 바꿀 수 있고, iOS와 Android 어디서도 어색하지 않은 중립적인 선 굵기다.
- **쓰는 법:** `components/icon.tsx`의 `Icon`과 `IconName`만 쓴다. 새 아이콘이 필요하면 `IconName`에 이름을 더한다(Ionicons에 있는 글리프인지 확인). 기본은 outline, `filled`면 채운 모양.
- **접근성:** 버튼 안 아이콘은 장식이다(레이블은 버튼에 단다). 아이콘만 있는 버튼도 버튼에 `accessibilityLabel`을 단다. 아이콘 자체가 뜻을 전할 때만 `Icon`에 `accessibilityLabel`을 준다. 레이블이 없으면 화면 낭독기가 건너뛴다.
- **이모지:** UI 아이콘으로 쓰지 않는다. 챌린지 아이콘(`challenges.icon`)은 사용자가 고른 콘텐츠라 예외다. 글자 `✓` 같은 기호도 아이콘으로 바꾼다(R-26).
- 하단 탭 아이콘은 M6-T3에서 붙였다(`app/(tabs)/_layout.tsx`).

## 7. 글꼴과 라이선스
- 시스템 글꼴을 쓴다(iOS는 SF Pro와 Apple SD Gothic Neo, Android는 Roboto와 Noto Sans CJK). 앱에 글꼴 파일을 넣지 않으므로 배포 라이선스 파일도 없다.
- **고른 이유:** 한국어 글꼴 파일은 수 MB로 크고 불러오기 전 깜빡임이 생긴다. 시스템 글꼴은 OS 글씨 크기 설정, 접근성과 가장 잘 맞고 전 연령 사용자에게 익숙하다. 개성은 글꼴 대신 색 역할과 채움으로 낸다.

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
