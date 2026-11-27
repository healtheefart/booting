// 부모 AppText 안에 끼우는 이모지 조각이라 크기·줄 간격을 부모에서 물려받아야 한다. AppText는 크기를 새로 정해 쓸 수 없다(SOC-R8).
// eslint-disable-next-line no-restricted-imports
import { Platform, Text } from 'react-native';

import { emojiFontFamily } from './emoji-font';

/**
 * 챌린지 아이콘(이모지)과 제목을 한 줄로 그린다. 부모 `AppText` 안에 놓는다.
 * Android 8.1 이하에서는 아이콘 부분만 포함한 이모지 글꼴로 그린다(CHL-R14, ADR-0014). 제목 글꼴은 그대로다.
 */
export function IconTitle({ icon, title }: { icon: string | null; title: string }) {
  if (!icon) return <>{title}</>;
  const fontFamily = emojiFontFamily(Platform.OS, Platform.Version);
  return (
    <>
      <Text style={fontFamily ? { fontFamily } : undefined}>{icon}</Text>
      {` ${title}`}
    </>
  );
}
