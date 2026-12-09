NotoColorEmoji.ttf
 - Noto Color Emoji (CBDT 비트맵 형식), Version 2.047 (Unicode 16.0)
 - 출처: https://github.com/googlefonts/noto-emoji/blob/v2.047/fonts/NotoColorEmoji.ttf
 - 라이선스: SIL Open Font License 1.1 (NotoColorEmoji-OFL.txt, 출처 https://github.com/googlefonts/noto-emoji/blob/v2.047/fonts/LICENSE)
 - 용도: Android 8.1 이하에서만 챌린지 아이콘 이모지에 쓴다(ADR-0014). app.json의 expo-font 플러그인이 Android에만 넣는다.

WantedSans-Regular.ttf, WantedSans-SemiBold.ttf, WantedSans-Bold.ttf
 - Wanted Sans 1.0.3 정적 TTF(세 굵기만)
 - 출처: https://github.com/wanteddev/wanted-sans/releases/tag/v1.0.3 (WantedSans-1.0.3.zip의 ttf/)
 - 라이선스: SIL Open Font License 1.1 (WantedSans-OFL.txt, 같은 zip의 OFL.txt)
 - 용도: 앱 전체 글자(ADR-0041). app.config.ts 플러그인에 넣지 않고 앱 시작 때 expo-font useFonts로 불러온다(네이티브 다시 빌드 없음).
