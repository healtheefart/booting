import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, type IconName } from '@/components/icon';
import { AppText } from '@/components/ui';
import { cameraColors, control, lightColors, radius, space, touch } from '@/src/lib/theme';
import { RECORD_MS, remainingSeconds } from './capture-logic';
import { recordStrings } from './strings';

// 가로 촬영 화면의 카메라 위 겹침(REC-R2·R15·R21). props만 받아 그리기만 한다(상태·타이머·카메라 연결은 camera.tsx).
// 배치: 닫기는 왼쪽 위, 쪽지 글(topText)은 위쪽 가운데, 지금 시각은 화면 가운데,
// 촬영 버튼은 오른쪽 가운데이고 플래시·전환은 그 위아래(같은 오른쪽 열), 안내 글은 아래 가운데.
// 휴대폰 방향은 받지 않는다: 세로로 들려 있어도 촬영 버튼을 막거나 돌리라는 문구를 보이지 않는다.

/** 촬영 버튼 둘레 진행 표시의 칸 수 */
const RING_SEGMENTS = 12;
/** 오른쪽 열(촬영 버튼과 진행 링) 너비 */
const RECORD_AREA = control.recordButton + space.xl;

/** 문장마다 줄을 나눈다. 한국어 문장이 단어 가운데서 줄이 바뀌지 않게 한다(R-08). 글자는 그대로다. */
const sentenceLines = (text: string) => text.replace(/\. /g, '.\n');

export type CameraInsets = { top: number; right: number; bottom: number; left: number };

export type CameraControlsProps = {
  insets: CameraInsets;
  /** 가운데 큰 시각(KST HH:mm) */
  clock: string;
  /** 위쪽 가운데 글(쪽지 답장 때 쪽지 글). 비었거나 공백뿐이면 그리지 않는다. */
  topText?: string;
  ready: boolean;
  recording: boolean;
  elapsedMs: number;
  reduceMotion: boolean;
  notice: string | null;
  /** 후면이고 기기에 플래시가 있을 때만 플래시 버튼을 보인다(REC-R15) */
  hasTorch: boolean;
  torch: boolean;
  onClose: () => void;
  onToggleTorch: () => void;
  onFlip: () => void;
  onRecord: () => void;
};

export function CameraControls({
  insets,
  clock,
  topText,
  ready,
  recording,
  elapsedMs,
  reduceMotion,
  notice,
  hasTorch,
  torch,
  onClose,
  onToggleTorch,
  onFlip,
  onRecord,
}: CameraControlsProps) {
  const s = recordStrings.camera;
  const top = topText?.trim() ?? '';
  const progress = Math.min(1, elapsedMs / RECORD_MS);
  const filledSegments = Math.floor(progress * RING_SEGMENTS);
  const edgeTop = insets.top + space.md;
  const edgeBottom = insets.bottom + space.md;
  const edgeLeft = insets.left + space.lg;
  const edgeRight = insets.right + space.lg;
  // 가운데 글(위쪽 글·안내)은 왼쪽 닫기 버튼과 오른쪽 열을 피해 놓는다.
  const middle = { left: edgeLeft + touch.min + space.md, right: edgeRight + RECORD_AREA + space.md };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* 닫기는 왼쪽 위. 스크린 리더가 가장 먼저 읽게 맨 앞에 둔다. */}
      <View style={[styles.closeHolder, { top: edgeTop, left: edgeLeft }]}>
        {iconButton({ icon: 'close', a11y: recordStrings.common.closeLabel, onPress: onClose })}
      </View>

      {/* 지금 시각: 화면 가운데에 크게, 밝은 곳에서도 읽히게 어둠막 위에(R-09) */}
      <View testID="camera-clock" style={styles.clockHolder} pointerEvents="none">
        <View style={styles.scrim}>
          <AppText variant="display" color={cameraColors.onCamera} style={styles.center}>
            {clock}
          </AppText>
        </View>
      </View>

      {top !== '' ? (
        <View testID="camera-top-text" style={[styles.row, { top: edgeTop, ...middle }]} pointerEvents="none">
          <View style={styles.scrim}>
            <AppText
              variant="heading"
              color={cameraColors.onCamera}
              style={styles.center}
              textBreakStrategy="balanced"
              lineBreakStrategyIOS="hangul-word"
            >
              {top}
            </AppText>
          </View>
        </View>
      ) : null}

      {/* 안내·남은 시간·알림 글은 아래 가운데 */}
      <View style={[styles.row, styles.bottomRow, { bottom: edgeBottom, ...middle }]} pointerEvents="none">
        {notice ? (
          <View style={styles.scrim} accessibilityLiveRegion="polite">
            <AppText variant="label" color={cameraColors.onCamera} style={styles.center}>
              {notice}
            </AppText>
          </View>
        ) : null}
        <View style={styles.scrim}>
          <AppText
            variant="body"
            color={cameraColors.onCamera}
            style={styles.center}
            textBreakStrategy="balanced"
            lineBreakStrategyIOS="hangul-word"
          >
            {sentenceLines(recording ? `${s.recordingHint} ${s.remaining(remainingSeconds(elapsedMs))}` : s.hint)}
          </AppText>
        </View>
      </View>

      {/* 오른쪽 열: 플래시(위), 촬영 버튼(가운데), 전환(아래). 가로로 쥔 엄지가 닿는 곳(디자인 중심 2) */}
      <View
        style={[styles.rightColumn, { top: edgeTop, bottom: edgeBottom, right: edgeRight }]}
        pointerEvents="box-none"
      >
        <View style={styles.sideSlot}>
          {hasTorch
            ? iconButton({
                icon: torch ? 'flashOff' : 'flash',
                a11y: torch ? s.flashLabelOff : s.flashLabelOn,
                onPress: onToggleTorch,
              })
            : null}
        </View>
        <View style={styles.recordArea}>
          {/* 버튼 둘레 3초 진행 표시. 동작 줄이기면 움직이는 칸 대신 남은 초 숫자만 보여 준다. */}
          {recording && !reduceMotion ? (
            <View style={styles.ring} pointerEvents="none" importantForAccessibility="no-hide-descendants">
              {Array.from({ length: RING_SEGMENTS }, (_, i) => (
                <View key={i} style={[styles.ringSlot, { transform: [{ rotate: `${(360 / RING_SEGMENTS) * i}deg` }] }]}>
                  <View style={[styles.ringSegment, i < filledSegments && styles.ringSegmentFilled]} />
                </View>
              ))}
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={s.recordButtonLabel}
            accessibilityHint={s.recordButtonHint}
            accessibilityState={{ disabled: !ready, busy: recording }}
            disabled={!ready}
            onPress={onRecord}
            style={[styles.recordButton, recording && styles.recordButtonActive, !ready && styles.dimmed]}
          >
            {recording && reduceMotion ? (
              <AppText variant="title" color={cameraColors.onCamera} importantForAccessibility="no">
                {remainingSeconds(elapsedMs)}
              </AppText>
            ) : (
              <View style={[styles.recordDot, recording && styles.recordDotActive]} />
            )}
          </Pressable>
        </View>
        <View style={styles.sideSlot}>
          {iconButton({ icon: 'flipCamera', a11y: s.flipLabel, onPress: onFlip, disabled: recording })}
        </View>
      </View>
    </View>
  );
}

// 컴포넌트가 아닌 함수로 부른다: 요소 트리에 Pressable이 바로 남아 렌더 테스트가 레이블·크기를 본다.
function iconButton({
  icon,
  a11y,
  onPress,
  disabled,
}: {
  icon: IconName;
  a11y: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.iconButton, disabled && styles.dimmed]}
    >
      <Icon name={icon} color={cameraColors.onCamera} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  dimmed: { opacity: 0.5 },
  clockHolder: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { position: 'absolute', alignItems: 'center', gap: space.sm },
  bottomRow: { justifyContent: 'flex-end' },
  closeHolder: { position: 'absolute' },
  rightColumn: {
    position: 'absolute',
    width: RECORD_AREA,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
  },
  sideSlot: { minHeight: touch.min + space.xs, alignItems: 'center', justifyContent: 'center' },
  iconButton: {
    minHeight: touch.min + space.xs,
    minWidth: touch.min + space.xs,
    borderRadius: radius.pill,
    backgroundColor: cameraColors.scrim,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  scrim: {
    backgroundColor: cameraColors.scrim,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    maxWidth: '100%',
  },
  recordArea: {
    width: RECORD_AREA,
    height: RECORD_AREA,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  ringSlot: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center' },
  ringSegment: { width: space.xs, height: space.sm, borderRadius: radius.pill, backgroundColor: cameraColors.track },
  ringSegmentFilled: { backgroundColor: lightColors.record },
  recordButton: {
    width: control.recordButton,
    height: control.recordButton,
    borderRadius: control.recordButton / 2,
    borderWidth: space.xs,
    borderColor: cameraColors.onCamera,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordButtonActive: { borderColor: lightColors.record },
  recordDot: {
    width: control.recordButtonInner,
    height: control.recordButtonInner,
    borderRadius: control.recordButtonInner / 2,
    backgroundColor: lightColors.record,
  },
  recordDotActive: { width: space.xxxl - space.sm, height: space.xxxl - space.sm, borderRadius: radius.sm },
});
