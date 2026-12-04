import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useMicrophonePermission,
  useVideoOutput,
} from 'react-native-vision-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '@/components/icon';
import { AppButton, AppText, useReduceMotion } from '@/components/ui';
import { cameraColors, control, lightColors, radius, space, touch } from '@/src/lib/theme';
import {
  RECORD_MS,
  createCaptureController,
  remainingSeconds,
  type CaptureController,
  type CaptureResult,
} from './capture-logic';
import { useCameraPrefs } from './camera-prefs';
import { toFileUri } from './file-job-storage';
import { deleteLocalFile } from './native-io';
import { videoOutputOptions } from './recording-options';
import { recordStrings } from './strings';

// 앱 카메라 화면(REC-R1~R3, R15). 갤러리 선택 경로는 없다(core-beliefs 3, ESLint가 import를 막는다).
// 타이밍·판정 로직은 capture-logic.ts(테스트됨), 여기는 화면과 vision-camera 연결만 한다.

const TOAST_MS = 2500;
/** 촬영 버튼 둘레 진행 표시의 칸 수 */
const RING_SEGMENTS = 12;
const output = videoOutputOptions();

/** 문장마다 줄을 나눈다. 한국어 문장이 단어 가운데서 줄이 바뀌지 않게 한다(R-08). 글자는 그대로다. */
const sentenceLines = (text: string) => text.replace(/\. /g, '.\n');

export type CapturedClip = { uri: string; durationMs: number };

export function RecordCamera({ onClip, onClose }: { onClip: (clip: CapturedClip) => void; onClose: () => void }) {
  const cam = useCameraPermission();
  const mic = useMicrophonePermission();

  if (!cam.hasPermission || !mic.hasPermission) {
    return <PermissionGuide cam={cam} mic={mic} onClose={onClose} />;
  }
  return <CameraStage onClip={onClip} onClose={onClose} />;
}

type PermissionLike = {
  hasPermission: boolean;
  canRequestPermission: boolean;
  requestPermission: () => Promise<boolean>;
};

// 권한이 없으면 왜 필요한지 보여 주고, 처음이면 허용을 요청하고, 거절했으면 설정으로 보낸다(REC-R1).
function PermissionGuide({ cam, mic, onClose }: { cam: PermissionLike; mic: PermissionLike; onClose: () => void }) {
  const s = recordStrings.permission;
  const canAsk = cam.canRequestPermission || mic.canRequestPermission;
  const request = async () => {
    if (!cam.hasPermission) await cam.requestPermission();
    if (!mic.hasPermission) await mic.requestPermission();
  };
  return (
    <View style={styles.guide}>
      <AppText variant="title" accessibilityRole="header" style={styles.center}>
        {s.title}
      </AppText>
      <AppText variant="body" color={lightColors.textMuted} style={styles.center}>
        {s.body}
      </AppText>
      {canAsk ? (
        <AppButton label={s.request} accessibilityLabel={s.requestLabel} onPress={() => void request()} />
      ) : (
        <>
          <AppText variant="body" color={lightColors.textMuted} style={styles.center}>
            {s.settingsHint}
          </AppText>
          <AppButton
            label={s.openSettings}
            accessibilityLabel={s.openSettingsLabel}
            onPress={() => void Linking.openSettings()}
          />
        </>
      )}
      <AppButton
        label={recordStrings.common.close}
        accessibilityLabel={recordStrings.common.closeLabel}
        variant="secondary"
        onPress={onClose}
      />
    </View>
  );
}

function CameraStage({ onClip, onClose }: { onClip: (clip: CapturedClip) => void; onClose: () => void }) {
  const s = recordStrings.camera;
  const insets = useSafeAreaInsets();
  const position = useCameraPrefs((p) => p.position);
  const toggleDirection = useCameraPrefs((p) => p.toggle);
  const device = useCameraDevice(position);
  const reduceMotion = useReduceMotion();
  // 1280×720 가로, 약 2Mbps, 오디오 포함, mp4(REC-R3). vision-camera는 크기를 세로 기준(짧은 변이 width)으로
  // 적으므로 너비·높이를 바꿔 넘긴다(CommonResolutions.HD_16_9 = 720×1280과 같다).
  const videoOutput = useVideoOutput({
    targetResolution: { width: output.resolution.height, height: output.resolution.width },
    targetBitRate: output.targetBitRate,
    enableAudio: output.enableAudio,
    fileType: output.fileType,
  });
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const onClipRef = useRef(onClip);
  const controllerRef = useRef<CaptureController | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    onClipRef.current = onClip;
  }, [onClip]);

  // 녹화 흐름 컨트롤러. 카메라 출력이 바뀌면 새로 만든다.
  useEffect(() => {
    // 화면이 사라지면서 취소한 녹화의 결과(interrupted)는 보여 주지 않는다.
    let disposed = false;
    const showNotice = (text: string) => {
      setNotice(text);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(null), TOAST_MS);
    };
    const controller = createCaptureController({
      createRecorder: () => videoOutput.createRecorder({}),
      now: Date.now,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      deleteFile: deleteLocalFile,
      onResult: (r: CaptureResult) => {
        if (disposed) return;
        setRecording(false);
        if (r.kind === 'clip') {
          AccessibilityInfo.announceForAccessibility(s.recordingDone);
          onClipRef.current({ uri: toFileUri(r.uri), durationMs: r.durationMs });
          return;
        }
        // 3초 전에 끊겼거나 실패하면 진행 표시를 비우고 다시 찍으라고 알린다(REC-R2).
        setElapsedMs(0);
        const text = r.kind === 'interrupted' ? s.interrupted : s.failed;
        AccessibilityInfo.announceForAccessibility(text);
        showNotice(text);
      },
    });
    controllerRef.current = controller;
    // 전화가 오거나 앱이 백그라운드로 가면 녹화를 버린다(설계 "엣지 케이스").
    const sub = AppState.addEventListener('change', (state) => {
      const active = state === 'active';
      setAppActive(active);
      if (!active) {
        setRecording(false);
        void controller.cancel();
      }
    });
    return () => {
      disposed = true;
      sub.remove();
      void controller.cancel();
      controllerRef.current = null;
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    };
  }, [videoOutput, s.recordingDone, s.interrupted, s.failed]);

  // 남은 시간 표시(앱 타이머와 별개로 화면만 갱신한다)
  useEffect(() => {
    if (!recording) return;
    const startedAt = Date.now();
    const id = setInterval(() => setElapsedMs(Date.now() - startedAt), 100);
    return () => clearInterval(id);
  }, [recording]);

  // 전면에는 플래시 버튼이 없다(REC-R15). 전면으로 바꿀 때 플래시 상태도 끈다.
  const hasTorch = position === 'back' && device?.hasTorch === true;

  if (!device) {
    return (
      <View style={styles.guide}>
        <AppText style={styles.center}>{s.noDevice}</AppText>
        <AppButton
          label={recordStrings.common.close}
          accessibilityLabel={recordStrings.common.closeLabel}
          onPress={onClose}
        />
      </View>
    );
  }

  // 한 번 누르면 3초 동안 찍고 저절로 멈춘다. 녹화 중에 다시 눌러도 아무 일도 없다(중간 정지 없음).
  const press = () => {
    const controller = controllerRef.current;
    if (!ready || recording || controller === null || controller.isBusy()) return;
    setElapsedMs(0);
    setRecording(true);
    AccessibilityInfo.announceForAccessibility(s.recordingStarted);
    void controller.press();
  };
  const flip = () => {
    setTorch(false);
    toggleDirection();
  };
  const progress = Math.min(1, elapsedMs / RECORD_MS);
  const filledSegments = Math.floor(progress * RING_SEGMENTS);

  return (
    <View style={styles.stage}>
      <Camera
        style={StyleSheet.absoluteFill}
        isActive={appActive}
        device={device}
        outputs={[videoOutput]}
        torchMode={torch && hasTorch ? 'on' : 'off'}
        onStarted={() => setReady(true)}
        onStopped={() => setReady(false)}
      />

      {/* 휴대폰 위쪽 영역(노치·상태 표시줄) 아래에 버튼을 둔다(R-05) */}
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
        <IconButton icon="close" a11y={recordStrings.common.closeLabel} onPress={onClose} />
        <View style={styles.topRight}>
          {hasTorch ? (
            <IconButton
              icon={torch ? 'flashOff' : 'flash'}
              a11y={torch ? s.flashLabelOff : s.flashLabelOn}
              onPress={() => setTorch((t) => !t)}
            />
          ) : null}
          <IconButton icon="flipCamera" a11y={s.flipLabel} onPress={flip} disabled={recording} />
        </View>
      </View>

      {/* 촬영 버튼은 화면 아래 가운데, 엄지가 닿는 곳에 둔다(디자인 중심 2) */}
      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.xl }]}>
        {notice ? (
          <View style={styles.scrim} accessibilityLiveRegion="polite">
            <AppText variant="label" color={cameraColors.onCamera} style={styles.center}>
              {notice}
            </AppText>
          </View>
        ) : null}
        {/* 밝은 곳을 찍어도 읽히게 글자 뒤에 반투명 어둠막을 둔다(R-09) */}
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
            onPress={press}
            style={[styles.recordButton, recording && styles.recordButtonActive, !ready && { opacity: 0.5 }]}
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
      </View>
    </View>
  );
}

function IconButton({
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
      style={[styles.iconButton, disabled && { opacity: 0.5 }]}
    >
      <Icon name={icon} color={cameraColors.onCamera} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: cameraColors.stage },
  guide: {
    flex: 1,
    backgroundColor: lightColors.background,
    paddingHorizontal: space.screen,
    paddingVertical: space.xl,
    gap: space.lg,
    justifyContent: 'center',
  },
  center: { textAlign: 'center' },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: space.sm,
  },
  topRight: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space.sm, flexShrink: 1 },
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
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.screen,
    gap: space.md,
    alignItems: 'center',
  },
  scrim: {
    backgroundColor: cameraColors.scrim,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    maxWidth: '100%',
  },
  recordArea: {
    width: control.recordButton + space.xl,
    height: control.recordButton + space.xl,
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
