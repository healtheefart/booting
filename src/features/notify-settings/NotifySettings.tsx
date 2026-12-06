import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, SwitchRow } from '@/components/ui';
import { lightColors, space } from '@/src/lib/theme';
import { type NotifyValues, useNotifySettings } from './hooks';
import { notifySettingsStrings as s } from './strings';

// 알림 설정(SOC-R15): 채팅·챌린지·쪽지 알림을 종류별로 켜고 끈다. 설정 화면의 한 묶음 안에 들어간다.
// 누르면 바뀐 칸만 저장하고, 실패하면 훅이 원래 값으로 되돌리며 여기서 안내를 띄운다.
const ROWS: { key: keyof NotifyValues; label: string }[] = [
  { key: 'chat', label: s.chat },
  { key: 'challenge', label: s.challenge },
  { key: 'note', label: s.note },
];

export function NotifySettings() {
  const settings = useNotifySettings();
  return (
    <>
      {ROWS.map(({ key, label }, i) => (
        <Fragment key={key}>
          {i > 0 ? <View style={styles.divider} /> : null}
          <SwitchRow
            label={label}
            accessibilityLabel={label}
            value={settings[key]}
            disabled={!settings.ready}
            // 실패는 훅이 되돌리고 failed로 알린다. 거부를 여기서 삼켜 처리 안 된 거부가 남지 않게 한다.
            onValueChange={(v) => void settings.set({ [key]: v }).catch(() => undefined)}
            style={styles.switchRow}
          />
        </Fragment>
      ))}
      {settings.failed ? (
        <AppText color={lightColors.danger} accessibilityRole="alert" style={styles.inlineError}>
          {s.saveFailed}
        </AppText>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  switchRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.screen,
    paddingVertical: space.md,
  },
  inlineError: { paddingHorizontal: space.screen, paddingBottom: space.md },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: lightColors.border, marginLeft: space.screen },
});
