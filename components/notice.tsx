import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { Icon, type IconName } from '@/components/icon';
import { AppText, useReduceMotion } from '@/components/ui';
import { lightColors, radius, shadow, space, touch } from '@/src/lib/theme';

// 화면 안 안내(토스트). 문구는 부르는 쪽이 넘긴다.
// 받은 문장은 화면 표시와 화면 낭독기 읽기에만 쓴다. 기록·오류 보고로 보내지 않는다(보안 검토).

export type NoticeTone = 'info' | 'success' | 'error';

type ShowOptions = { onDismiss?: () => void };

type NoticeApi = { show(message: string, tone?: NoticeTone, options?: ShowOptions): void };

type Current = { id: number; message: string; tone: NoticeTone; onDismiss?: () => void };

/** 확인이 필요 없는 안내가 떠 있는 시간 */
const AUTO_HIDE_MS = 4000;
const FADE_MS = 180;

// Provider 밖에서 불러도 깨지지 않게, 화면에 보이지는 않고 읽어 주기만 한다.
const fallback: NoticeApi = {
  show(message) {
    AccessibilityInfo.announceForAccessibility(message);
  },
};

const NoticeContext = createContext<NoticeApi>(fallback);

export const useNotice = (): NoticeApi => useContext(NoticeContext);

// 종류별 색과 아이콘. 글자·바탕 조합은 textPairs에 있는 것만 쓴다.
const toneStyle: Record<NoticeTone, { background: string; text: string; border: string; icon: IconName }> = {
  info: { background: lightColors.surface, text: lightColors.text, border: lightColors.border, icon: 'notifications' },
  success: { background: lightColors.surface, text: lightColors.success, border: lightColors.border, icon: 'check' },
  error: { background: lightColors.danger, text: lightColors.onDanger, border: lightColors.danger, icon: 'alert' },
};

/**
 * 안내 대기열. 맨 앞이 화면에 보인다.
 * - 맨 앞이 확인이 필요한 안내(`onDismiss`)면 새 안내는 뒤에 줄을 선다. 확인 뒤 동작이 사라지지 않게 한다.
 * - 맨 앞이 확인이 필요 없는 안내면 새 안내가 그 자리를 바로 차지한다.
 */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Current[]>([]);
  const nextId = useRef(0);

  const show = useCallback((message: string, tone: NoticeTone = 'info', options?: ShowOptions) => {
    nextId.current += 1;
    const notice: Current = { id: nextId.current, message, tone, onDismiss: options?.onDismiss };
    setQueue((q) => {
      const head = q[0];
      if (!head) return [notice];
      if (head.onDismiss) return [...q, notice];
      return [notice, ...q.slice(1)];
    });
  }, []);

  const api = useMemo<NoticeApi>(() => ({ show }), [show]);

  const close = useCallback((id: number) => {
    setQueue((q) => q.filter((n) => n.id !== id));
  }, []);

  const current = queue[0];
  const banner = current ? <NoticeBanner key={current.id} notice={current} onClose={close} /> : null;

  return (
    <NoticeContext.Provider value={api}>
      <View style={styles.root}>
        {children}
        {/* iOS 모달 화면은 루트 위에 따로 뜨므로, 안내가 가려지지 않게 창 맨 위에 그린다 */}
        {banner && Platform.OS === 'ios' ? <FullWindowOverlay>{banner}</FullWindowOverlay> : banner}
      </View>
    </NoticeContext.Provider>
  );
}

function NoticeBanner({ notice, onClose }: { notice: Current; onClose: (id: number) => void }) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [opacity] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  const closing = useRef(false);
  const { id, message, onDismiss } = notice;
  const tone = toneStyle[notice.tone];

  // 화면에 보일 때 화면 낭독기가 읽는다(대기열에서 기다리던 안내는 차례가 올 때 읽는다).
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(message);
  }, [message]);

  const dismiss = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const finish = () => {
      onClose(id);
      onDismiss?.();
    };
    if (reduceMotion) {
      finish();
      return;
    }
    Animated.timing(opacity, { toValue: 0, duration: FADE_MS, useNativeDriver: true }).start(finish);
  }, [id, onClose, onDismiss, opacity, reduceMotion]);

  // 나타날 때 페이드(동작 줄이기면 바로 보인다).
  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      return;
    }
    const fade = Animated.timing(opacity, { toValue: 1, duration: FADE_MS, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [opacity, reduceMotion]);

  // 확인이 필요 없는 안내만 저절로 사라진다.
  useEffect(() => {
    if (onDismiss) return;
    const timer = setTimeout(dismiss, AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [dismiss, onDismiss]);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { top: insets.top + space.sm, left: insets.left + space.screen, right: insets.right + space.screen, opacity },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={message}
        onPress={dismiss}
        style={[styles.banner, { backgroundColor: tone.background, borderColor: tone.border }]}
      >
        <Icon name={tone.icon} color={tone.text} />
        <AppText variant="body" color={tone.text} style={styles.text}>
          {message}
        </AppText>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  wrap: { position: 'absolute' },
  banner: {
    ...shadow.raised,
    minHeight: touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  text: { flex: 1 },
});
