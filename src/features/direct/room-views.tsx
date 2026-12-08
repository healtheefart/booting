import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui';
import { groupStrings } from '@/src/features/groups';
import { lightColors, radius, space, touch } from '@/src/lib/theme';

import { directStrings as s } from './strings';

// 방 목록 행과 채팅 머리(GRP-R24, CHAT-R12, R17). 값은 화면이 만들어 넘기고 여기서는 그리기만 한다.

/** 채팅 알림을 끈 방 표시(CHAT-R17). 활동 소식만 끈 방에는 붙이지 않는다(부르는 쪽이 chat_muted만 넘김) */
export function MutedBadge({ muted }: { muted: boolean }) {
  if (!muted) return null;
  return <Icon name="notificationsOff" color={lightColors.textMuted} accessibilityLabel={s.muted} />;
}

export type RoomAvatar = { name: string; uri: string | null };

/** 그룹 탭 목록의 방 한 줄. 1대1 방은 상대 아바타를 앞에 둔다 */
export function RoomListItem({
  title,
  a11yLabel,
  muted,
  unread,
  unreadLabel,
  avatar,
  onPress,
}: {
  title: string;
  /** 행 이름(예: "우리 가족 그룹 열기") */
  a11yLabel: string;
  muted: boolean;
  /** 안 읽은 수 배지 글자(없으면 null) */
  unread: string | null;
  unreadLabel?: string;
  avatar: RoomAvatar | null;
  onPress: () => void;
}) {
  // 행 전체가 하나로 읽히므로 알림 꺼짐·안 읽은 수를 행 레이블에 잇는다
  const label = [a11yLabel, muted ? s.muted : null, unread && unreadLabel ? unreadLabel : null]
    .filter((x): x is string => x !== null)
    .join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {avatar ? (
        <Avatar name={avatar.name} label={groupStrings.info.avatarLabel(avatar.name)} uri={avatar.uri} size={40} />
      ) : null}
      <AppText variant="heading" style={styles.flex}>
        {title}
      </AppText>
      <MutedBadge muted={muted} />
      {unread ? (
        // 안 읽은 수는 행 레이블에 이미 있어 배지는 장식으로 숨긴다
        <View style={styles.badge} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <AppText variant="caption" weight="bold" color={lightColors.onDanger}>
            {unread}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

/** 채팅 화면 머리의 방 이름. 1대1 방은 상대 아바타, 채팅 알림을 껐으면 표시 */
export function RoomHeaderTitle({
  title,
  muted,
  avatar,
}: {
  title: string;
  muted: boolean;
  avatar: RoomAvatar | null;
}) {
  return (
    <View style={styles.headerRow}>
      {avatar ? (
        <Avatar name={avatar.name} label={groupStrings.info.avatarLabel(avatar.name)} uri={avatar.uri} size={40} />
      ) : null}
      <AppText variant="title" accessibilityRole="header" style={styles.shrink}>
        {title}
      </AppText>
      <MutedBadge muted={muted} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  card: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: lightColors.surface,
    borderRadius: radius.lg,
  },
  pressed: { backgroundColor: lightColors.surfaceMuted },
  badge: {
    minWidth: touch.min - space.lg,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs / 2,
    borderRadius: radius.pill,
    alignItems: 'center',
    backgroundColor: lightColors.danger,
  },
});
