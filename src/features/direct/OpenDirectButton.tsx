import { useState } from 'react';
import { View } from 'react-native';

import { AppButton, AppText } from '@/components/ui';
import { getSupabase } from '@/src/lib/supabase';
import { lightColors, space } from '@/src/lib/theme';

import { directErrorMessage } from './errors';
import { findDirectRoom } from './queries';
import { directStrings as s } from './strings';

/**
 * 멤버 목록의 "1대1 채팅" 버튼(GRP-R21). 누르면 열린 방을 찾기만 한다:
 * 있으면 그 방(onOpenRoom), 없으면 빈 1대1 방 화면(onOpenEmpty). 방은 그 화면에서 첫 메시지를 보낼 때 만든다.
 */
export function OpenDirectButton({
  otherId,
  name,
  onOpenRoom,
  onOpenEmpty,
}: {
  otherId: string;
  name: string;
  onOpenRoom: (roomId: string) => void;
  onOpenEmpty: (otherId: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = async () => {
    setError(null);
    setBusy(true);
    try {
      const roomId = await findDirectRoom(getSupabase(), otherId);
      if (roomId) onOpenRoom(roomId);
      else onOpenEmpty(otherId);
    } catch (e) {
      setError(directErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.xs }}>
      <AppButton
        variant="secondary"
        label={s.open}
        accessibilityLabel={s.openLabel(name)}
        disabled={busy}
        onPress={() => void open()}
      />
      {error ? (
        <AppText variant="caption" color={lightColors.danger} accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}
