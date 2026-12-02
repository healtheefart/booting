import { useState } from 'react';
import { Image } from 'react-native';
import { InitialAvatar } from '@/components/ui';
import { lightColors } from '@/src/lib/theme';

// 아바타 공용 표시(AUTH-R5, GRP-R9): 사진 주소가 있으면 사진, 없거나 불러오지 못하면 닉네임 첫 글자.
// 사진 주소는 화면 표시에만 쓴다. 기록이나 접근성 레이블에 넣지 않는다(레이블은 부르는 쪽이 넘긴 label).
export function Avatar({
  name,
  label,
  uri,
  size = 44,
}: {
  name: string;
  label: string;
  uri: string | null | undefined;
  size?: number;
}) {
  // 불러오지 못한 주소를 기억한다. 주소가 바뀌면 다시 시도한다.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  if (!uri || failedUri === uri) return <InitialAvatar name={name} label={label} size={size} />;
  return (
    <Image
      source={{ uri }}
      accessible
      accessibilityLabel={label}
      onError={() => setFailedUri(uri)}
      // 사진을 받는 동안 빈 자리 대신 첫 글자 아바타와 같은 바탕을 보인다.
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: lightColors.accentSoft }}
    />
  );
}
