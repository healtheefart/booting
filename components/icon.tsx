import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { control, lightColors } from '@/src/lib/theme';

// 앱 UI 아이콘은 Ionicons(MIT) 한 세트만 쓴다(ADR-0031). 이모지는 UI 아이콘으로 쓰지 않는다(챌린지 아이콘은 사용자 콘텐츠라 예외).

type Glyph = ComponentProps<typeof Ionicons>['name'];

/** 앱 이름 → Ionicons 글리프. 기본은 outline, `filled`면 채운 모양(선택 상태용). 선만 있는 글리프는 둘이 같다. */
const glyphs = {
  challenges: { outline: 'checkbox-outline', filled: 'checkbox' },
  myRecords: { outline: 'calendar-outline', filled: 'calendar' },
  groups: { outline: 'people-outline', filled: 'people' },
  record: { outline: 'videocam-outline', filled: 'videocam' },
  flipCamera: { outline: 'camera-reverse-outline', filled: 'camera-reverse' },
  close: { outline: 'close', filled: 'close' },
  check: { outline: 'checkmark', filled: 'checkmark' },
  back: { outline: 'chevron-back', filled: 'chevron-back' },
  forward: { outline: 'chevron-forward', filled: 'chevron-forward' },
  add: { outline: 'add', filled: 'add' },
  send: { outline: 'send-outline', filled: 'send' },
  image: { outline: 'image-outline', filled: 'image' },
  settings: { outline: 'settings-outline', filled: 'settings' },
  notifications: { outline: 'notifications-outline', filled: 'notifications' },
  notificationsOff: { outline: 'notifications-off-outline', filled: 'notifications-off' },
  trash: { outline: 'trash-outline', filled: 'trash' },
  more: { outline: 'ellipsis-horizontal', filled: 'ellipsis-horizontal' },
  chat: { outline: 'chatbubble-outline', filled: 'chatbubble' },
  time: { outline: 'time-outline', filled: 'time' },
  refresh: { outline: 'refresh', filled: 'refresh' },
  alert: { outline: 'alert-circle-outline', filled: 'alert-circle' },
  upload: { outline: 'cloud-upload-outline', filled: 'cloud-upload' },
  person: { outline: 'person-outline', filled: 'person' },
  flash: { outline: 'flash-outline', filled: 'flash' },
  flashOff: { outline: 'flash-off-outline', filled: 'flash-off' },
  soundOn: { outline: 'volume-high-outline', filled: 'volume-high' },
  soundOff: { outline: 'volume-mute-outline', filled: 'volume-mute' },
  expand: { outline: 'expand-outline', filled: 'expand' },
} as const satisfies Record<string, { outline: Glyph; filled: Glyph }>;

export type IconName = keyof typeof glyphs;

/**
 * 앱 아이콘. `accessibilityLabel`이 있으면 이미지로 읽히고, 없으면 장식으로 보고 화면 낭독기가 건너뛴다.
 * 버튼 안의 아이콘은 버튼에 레이블을 달고 아이콘은 장식으로 둔다.
 */
export function Icon({
  name,
  size = control.iconSize,
  color = lightColors.text,
  accessibilityLabel,
  filled = false,
}: {
  name: IconName;
  size?: number;
  color?: string;
  accessibilityLabel?: string;
  filled?: boolean;
}) {
  const glyph = filled ? glyphs[name].filled : glyphs[name].outline;
  if (accessibilityLabel) {
    return (
      <Ionicons
        name={glyph}
        size={size}
        color={color}
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
      />
    );
  }
  return <Ionicons name={glyph} size={size} color={color} accessible={false} importantForAccessibility="no" />;
}
