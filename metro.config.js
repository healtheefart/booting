// Expo 기본 Metro 설정에 Sentry 소스맵 debug ID 주입을 더한다(#157).
// 소스맵 업로드 토큰은 여기에 적지 않는다. EAS 시크릿 SENTRY_AUTH_TOKEN 환경 변수로만 쓴다.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
