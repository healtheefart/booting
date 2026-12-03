import * as Sentry from '@sentry/react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { PolicyLinks } from '@/components/policy-links';
import { AppButton, AppText, ListRow } from '@/components/ui';
import { authStrings, logout, useProfileQuery, useSession, useSetLargeTextMutation } from '@/src/features/auth';
import { NotificationsOffBanner } from '@/src/features/chat';
import { useAvatarUrls, usePendingInviteStore } from '@/src/features/groups';
import { clearLastValues, clearRecordContextCache, clearUploadQueue } from '@/src/features/records';
import { resetMergeJobs } from '@/src/features/reel';
import { blockStrings } from '@/src/features/social';
import { lightColors, radius, space } from '@/src/lib/theme';

// 설정(모달, 깊이에 세지 않는다): 내 정보(수정은 settings/profile, AUTH-R5), 로그인 계정(AUTH-R13), 큰 글씨(AUTH-R6),
// 차단 목록(settings/blocked, SOC-R6), 로그아웃(AUTH-R9), 계정 삭제(settings/delete-account, SOC-R7).
// OS 알림 권한이 꺼져 있으면 안내 배너(CHAT-R10).
// 묶음마다 흰 면 하나(종이색 바탕 위)로 나누고, 되돌릴 수 없는 동작(로그아웃·계정 삭제)은 맨 아래 묶음에 둔다.
export default function SettingsScreen() {
  const s = authStrings.settings;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session } = useSession();
  const uid = session?.userId ?? '';
  const profile = useProfileQuery(session?.userId ?? null).data ?? null;
  const avatarPath = profile?.avatar_url ?? null;
  const avatarUrls = useAvatarUrls([avatarPath]).data;
  const setLargeText = useSetLargeTextMutation(uid);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const doLogout = async () => {
    setLoggingOut(true);
    setError(null);
    try {
      await logout({
        // 합치기 작업(합친 영상·임시 파일)을 먼저 정리해 다음 사용자에게 남지 않게 한다(AUTH-R9, #89).
        clearQueue: async () => {
          await resetMergeJobs();
          await clearUploadQueue();
          // 기기에 저장한 촬영 문맥(챌린지·내 제목·내 기록 시각)도 지운다(REC-R6, #75).
          await clearRecordContextCache();
          // 기기에 저장한 지난 입력값(고르기·예/아니요)도 지운다(REC-R19, #208).
          await clearLastValues();
        },
        clearQueryCache: () => queryClient.clear(),
        resetStores: () => usePendingInviteStore.setState({ code: null }),
        // 이 기기 푸시 토큰을 지우지 못한 오류(정리 함수를 거쳐 보낸다, 토큰 값은 없다)
        report: (e) => {
          Sentry.captureException(e);
        },
      });
      // 세션이 사라지면 _layout이 로그인 화면으로 보낸다.
    } catch {
      setError(s.logoutFailed);
      setLoggingOut(false);
    }
  };

  const confirmLogout = () =>
    Alert.alert(s.logoutConfirmTitle, s.logoutConfirmBody, [
      { text: s.cancel, style: 'cancel' },
      { text: s.logoutConfirm, style: 'destructive', onPress: () => void doLogout() },
    ]);

  const provider = session?.provider ? (s.providers[session.provider] ?? s.providerUnknown) : s.providerUnknown;
  const nickname = profile?.nickname ?? '';

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <AppText variant="title" accessibilityRole="header" style={styles.fill}>
            {s.title}
          </AppText>
          <AppButton
            label={s.close}
            accessibilityLabel={s.closeLabel}
            variant="ghost"
            icon="close"
            onPress={() => router.back()}
          />
        </View>

        <NotificationsOffBanner />

        <Section title={s.profile}>
          <View style={styles.profileRow}>
            <Avatar
              name={nickname}
              label={authStrings.avatar.labelFor(nickname)}
              uri={avatarPath ? avatarUrls?.[avatarPath] : null}
              size={56}
            />
            <AppText variant="heading" style={styles.fill}>
              {nickname || s.nicknameEmpty}
            </AppText>
            <AppButton
              label={s.profileEdit}
              accessibilityLabel={s.profileEditLabel}
              variant="secondary"
              disabled={!profile}
              onPress={() => router.push('/settings/profile')}
            />
          </View>
        </Section>

        <Section title={s.account}>
          <View style={styles.valueRow}>
            <AppText>{provider}</AppText>
          </View>
        </Section>

        <Section>
          <View style={styles.switchRow}>
            <View style={styles.fill}>
              <AppText variant="label">{s.largeText}</AppText>
              <AppText variant="caption" color={lightColors.textMuted}>
                {s.largeTextHint}
              </AppText>
            </View>
            <Switch
              accessibilityLabel={s.largeText}
              value={profile?.large_text ?? false}
              disabled={!profile}
              trackColor={{ false: lightColors.track, true: lightColors.accent }}
              onValueChange={(v) => setLargeText.mutate(v)}
            />
          </View>
          {setLargeText.isError ? (
            <AppText color={lightColors.danger} accessibilityRole="alert" style={styles.inlineError}>
              {s.largeTextFailed}
            </AppText>
          ) : null}
          <View style={styles.divider} />
          <ListRow
            title={blockStrings.listTitle}
            accessibilityLabel={blockStrings.listOpenLabel}
            trailing={<Icon name="forward" color={lightColors.textMuted} />}
            onPress={() => router.push('/settings/blocked')}
          />
        </Section>

        <View style={styles.dangerGroup}>
          {error ? (
            <AppText color={lightColors.danger} accessibilityRole="alert">
              {error}
            </AppText>
          ) : null}
          <AppButton
            label={loggingOut ? s.loggingOut : s.logout}
            accessibilityLabel={s.logoutLabel}
            variant="secondary"
            textColor={lightColors.danger}
            disabled={loggingOut}
            onPress={confirmLogout}
          />
          <AppButton
            label={s.deleteAccount}
            accessibilityLabel={s.deleteAccountLabel}
            variant="ghost"
            textColor={lightColors.danger}
            disabled={loggingOut}
            onPress={() => router.push('/settings/delete-account')}
          />
        </View>
        <PolicyLinks />
      </ScrollView>
    </SafeAreaView>
  );
}

/** 설정 한 묶음: 작은 제목(있으면)과 흰 면. */
function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <AppText variant="caption" color={lightColors.textMuted} accessibilityRole="header" style={styles.sectionTitle}>
          {title}
        </AppText>
      ) : null}
      <View style={styles.group}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: lightColors.background },
  content: { paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.xl },
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  section: { gap: space.sm },
  sectionTitle: { paddingHorizontal: space.xs },
  group: { backgroundColor: lightColors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  valueRow: { minHeight: 56, justifyContent: 'center', paddingHorizontal: space.screen },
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
  dangerGroup: { gap: space.sm },
});
