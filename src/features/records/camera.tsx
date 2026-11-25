import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import {
  Camera,
  CommonResolutions,
  useCameraDevice,
  useCameraPermission,
  useMicrophonePermission,
  useVideoOutput,
} from 'react-native-vision-camera';
import { AppButton, AppText, colors } from '@/components/ui';
import {
  MAX_RECORD_MS,
  createCaptureController,
  remainingSeconds,
  type CaptureController,
  type CaptureResult,
} from './capture-logic';
import { useCameraPrefs } from './camera-prefs';
import { toFileUri } from './file-job-storage';
import { deleteLocalFile } from './native-io';
import { recordStrings } from './strings';

// 앱 카메라 화면(REC-R1~R3, R15). 갤러리 선택 경로는 없다(core-beliefs 3, ESLint가 import를 막는다).
// 타이밍·판정 로직은 capture-logic.ts(테스트됨), 여기는 화면과 vision-camera 연결만 한다.

const RECORD_BUTTON_SIZE = 88;
const TOAST_MS = 2500;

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
      <AppText size={22} weight="bold" accessibilityRole="header" style={styles.center}>
        {s.title}
      </AppText>
      <AppText color={colors.muted} style={styles.center}>
        {s.body}
      </AppText>
      {canAsk ? (
        <AppButton label={s.request} accessibilityLabel={s.requestLabel} onPress={() => void request()} />
      ) : (
        <>
          <AppText color={colors.muted} style={styles.center}>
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
        background={colors.bg}
        textColor={colors.primary}
        borderColor={colors.border}
        onPress={onClose}
      />
    </View>
  );
}

function CameraStage({ onClip, onClose }: { onClip: (clip: CapturedClip) => void; onClose: () => void }) {
  const s = recordStrings.camera;
  const position = useCameraPrefs((p) => p.position);
  const toggleDirection = useCameraPrefs((p) => p.toggle);
  const device = useCameraDevice(position);
  // 720p, 약 2Mbps, 오디오 포함, mp4(REC-R3)
  const videoOutput = useVideoOutput({
    targetResolution: CommonResolutions.HD_16_9,
    targetBitRate: 2_000_000,
    enableAudio: true,
    fileType: 'mp4',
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
        setRecording(false);
        // 실패·너무 짧음이면 진행 막대를 비운다(멈춘 막대가 남아 녹화 중처럼 보이지 않게).
        if (r.kind !== 'clip') setElapsedMs(0);
        if (r.kind === 'clip') onClipRef.current({ uri: toFileUri(r.uri), durationMs: r.durationMs });
        else showNotice(r.kind === 'too-short' ? s.tooShort : s.failed);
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
      sub.remove();
      void controller.cancel();
      controllerRef.current = null;
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    };
  }, [videoOutput, s.tooShort, s.failed]);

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

  const press = () => {
    if (!ready) return;
    setElapsedMs(0);
    setRecording(true);
    void controllerRef.current?.press();
  };
  const release = () => void controllerRef.current?.release();
  const flip = () => {
    setTorch(false);
    toggleDirection();
  };
  const progress = Math.min(1, elapsedMs / MAX_RECORD_MS);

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

      <View style={styles.topBar}>
        <IconButton label={recordStrings.common.close} a11y={recordStrings.common.closeLabel} onPress={onClose} />
        <View style={styles.topRight}>
          {hasTorch ? (
            <IconButton
              label={torch ? s.flashOff : s.flashOn}
              a11y={torch ? s.flashLabelOff : s.flashLabelOn}
              onPress={() => setTorch((t) => !t)}
            />
          ) : null}
          <IconButton label={s.flip} a11y={s.flipLabel} onPress={flip} disabled={recording} />
        </View>
      </View>

      <View style={styles.bottom}>
        {notice ? (
          <View style={styles.toast} accessibilityLiveRegion="polite">
            <AppText color="#FFFFFF" weight="bold">
              {notice}
            </AppText>
          </View>
        ) : null}
        <AppText color="#FFFFFF" style={styles.center}>
          {recording ? `${s.recordingHint} ${s.remaining(remainingSeconds(elapsedMs))}` : s.hint}
        </AppText>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={s.recordButtonLabel}
          accessibilityHint={s.recordButtonHint}
          accessibilityState={{ disabled: !ready, busy: recording }}
          disabled={!ready}
          onPressIn={press}
          onPressOut={release}
          style={[styles.recordButton, recording && styles.recordButtonActive, !ready && { opacity: 0.5 }]}
        >
          <View style={[styles.recordDot, recording && styles.recordDotActive]} />
        </Pressable>
      </View>
    </View>
  );
}

function IconButton({
  label,
  a11y,
  onPress,
  disabled,
}: {
  label: string;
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
      <AppText color="#FFFFFF" weight="bold">
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: '#000000' },
  guide: { flex: 1, backgroundColor: colors.bg, padding: 24, gap: 16, justifyContent: 'center' },
  center: { textAlign: 'center' },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 48,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  topRight: { flexDirection: 'row', gap: 8 },
  iconButton: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 14,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingBottom: 40,
    paddingHorizontal: 24,
    gap: 12,
    alignItems: 'center',
  },
  toast: { backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  progressTrack: { alignSelf: 'stretch', height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.error },
  recordButton: {
    width: RECORD_BUTTON_SIZE,
    height: RECORD_BUTTON_SIZE,
    borderRadius: RECORD_BUTTON_SIZE / 2,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordButtonActive: { borderColor: colors.error },
  recordDot: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.error },
  recordDotActive: { width: 36, height: 36, borderRadius: 8 },
});
