import * as Sentry from '@sentry/react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { PolicyLinks } from '@/components/policy-links';
import { AppButton, AppText, colors } from '@/components/ui';
import { authStrings, logout, useProfileQuery, useSession, useSetLargeTextMutation } from '@/src/features/auth';
import { NotificationsOffBanner } from '@/src/features/chat';
import { useAvatarUrls, usePendingInviteStore } from '@/src/features/groups';
import { clearRecordContextCache, clearUploadQueue } from '@/src/features/records';
import { resetMergeJobs } from '@/src/features/reel';
import { blockStrings } from '@/src/features/social';

// 설정(모달, 깊이에 세지 않는다): 내 정보(수정은 settings/profile, AUTH-R5), 로그인 계정(AUTH-R13), 큰 글씨(AUTH-R6),
// 차단 목록(settings/blocked, SOC-R6), 로그아웃(AUTH-R9), 계정 삭제(settings/delete-account, SOC-R7).
// OS 알림 권한이 꺼져 있으면 안내 배너(CHAT-R10).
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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <AppText size={24} weight="bold" accessibilityRole="header">
            {s.title}
          </AppText>
          <AppButton
            label={s.close}
            accessibilityLabel={s.closeLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.border}
            onPress={() => router.back()}
          />
        </View>

        <NotificationsOffBanner />

        <View style={{ gap: 8 }}>
          <AppText weight="bold">{s.profile}</AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar
              name={nickname}
              label={authStrings.avatar.labelFor(nickname)}
              uri={avatarPath ? avatarUrls?.[avatarPath] : null}
              size={56}
            />
            <AppText size={18} style={{ flex: 1 }}>
              {nickname || s.nicknameEmpty}
            </AppText>
            <AppButton
              label={s.profileEdit}
              accessibilityLabel={s.profileEditLabel}
              background={colors.bg}
              textColor={colors.primary}
              borderColor={colors.border}
              disabled={!profile}
              onPress={() => router.push('/settings/profile')}
            />
          </View>
        </View>

        <View style={{ gap: 4 }}>
          <AppText weight="bold">{s.account}</AppText>
          <AppText>{provider}</AppText>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56 }}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <AppText weight="bold">{s.largeText}</AppText>
            <AppText size={14} color={colors.muted}>
              {s.largeTextHint}
            </AppText>
          </View>
          <Switch
            accessibilityLabel={s.largeText}
            value={profile?.large_text ?? false}
            disabled={!profile}
            onValueChange={(v) => setLargeText.mutate(v)}
          />
        </View>
        {setLargeText.isError ? (
          <AppText color={colors.error} accessibilityRole="alert">
            {s.largeTextFailed}
          </AppText>
        ) : null}

        <AppButton
          label={blockStrings.listTitle}
          accessibilityLabel={blockStrings.listOpenLabel}
          background={colors.bg}
          textColor={colors.primary}
          borderColor={colors.border}
          onPress={() => router.push('/settings/blocked')}
        />

        {error ? (
          <AppText color={colors.error} accessibilityRole="alert">
            {error}
          </AppText>
        ) : null}
        <AppButton
          label={loggingOut ? s.loggingOut : s.logout}
          accessibilityLabel={s.logoutLabel}
          background={colors.bg}
          textColor={colors.error}
          borderColor={colors.error}
          disabled={loggingOut}
          onPress={confirmLogout}
        />
        <AppButton
          label={s.deleteAccount}
          accessibilityLabel={s.deleteAccountLabel}
          background={colors.bg}
          textColor={colors.error}
          borderColor={colors.border}
          disabled={loggingOut}
          onPress={() => router.push('/settings/delete-account')}
        />
        <PolicyLinks />
      </ScrollView>
    </SafeAreaView>
  );
}
