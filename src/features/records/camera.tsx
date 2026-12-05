import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Linking, StyleSheet, View } from 'react-native';
import { lockAsync } from 'expo-screen-orientation';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useMicrophonePermission,
  useVideoOutput,
} from 'react-native-vision-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton, AppText, useReduceMotion } from '@/components/ui';
import { cameraColors, lightColors, space } from '@/src/lib/theme';
import { createCaptureController, type CaptureController, type CaptureResult } from './capture-logic';
import { CameraControls } from './camera-controls';
import {
  CAMERA_LOCKS,
  CAMERA_ORIENTATION_SOURCE,
  cameraLiveClock,
  lockCameraLandscape,
  msUntilNextMinute,
  restorePortrait,
} from './camera-orientation';
import { useCameraPrefs } from './camera-prefs';
import { toFileUri } from './file-job-storage';
import { deleteLocalFile } from './native-io';
import { videoOutputOptions } from './recording-options';
import { recordStrings } from './strings';

// 앱 카메라 화면(REC-R1~R3, R15, R21). 갤러리 선택 경로는 없다(core-beliefs 3, ESLint가 import를 막는다).
// 타이밍·판정 로직은 capture-logic.ts, 방향·시각은 camera-orientation.ts(테스트됨),
// 카메라 위 버튼·글 배치는 camera-controls.tsx, 여기는 상태와 vision-camera 연결만 한다.

const TOAST_MS = 2500;
const output = videoOutputOptions();
const orientationApi = { lockAsync };

export type CapturedClip = { uri: string; durationMs: number };

export function RecordCamera({
  onClip,
  onClose,
  topText,
}: {
  onClip: (clip: CapturedClip) => void;
  onClose: () => void;
  /** 촬영 화면 위쪽 가운데 글(쪽지 답장 때 쪽지 글) */
  topText?: string;
}) {
  const cam = useCameraPermission();
  const mic = useMicrophonePermission();

  // 권한 안내 화면은 세로 그대로다. 가로 잠금은 카메라가 열릴 때(CameraStage)만 건다.
  if (!cam.hasPermission || !mic.hasPermission) {
    return <PermissionGuide cam={cam} mic={mic} onClose={onClose} />;
  }
  return <CameraStage onClip={onClip} onClose={onClose} topText={topText} />;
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

function CameraStage({
  onClip,
  onClose,
  topText,
}: {
  onClip: (clip: CapturedClip) => void;
  onClose: () => void;
  topText?: string;
}) {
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
  const [clock, setClock] = useState(() => cameraLiveClock(new Date()));
  const onClipRef = useRef(onClip);
  const controllerRef = useRef<CaptureController | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    onClipRef.current = onClip;
  }, [onClip]);

  // 촬영 화면이 열려 있는 동안만 가로로 잠근다. 닫거나 녹화가 끝나 미리보기로 바뀌면(언마운트) 세로로 돌린다(REC-R21).
  // 잠금이 거절돼도 촬영은 계속된다(camera-orientation.ts가 실패를 삼킨다).
  // 카메라가 없어 안내 화면만 보일 때는 세로 그대로 둔다.
  const hasDevice = device !== undefined;
  useEffect(() => {
    if (!hasDevice) return;
    void lockCameraLandscape(orientationApi, CAMERA_LOCKS);
    return () => {
      void restorePortrait(orientationApi, CAMERA_LOCKS);
    };
  }, [hasDevice]);

  // 가운데 시각: 다음 분 경계에 타이머 하나를 걸고, 울리면 시각을 바꾸고 다시 건다(폴링 없음).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        setClock(cameraLiveClock(new Date()));
        schedule();
      }, msUntilNextMinute(new Date()));
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);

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

  return (
    <View style={styles.stage}>
      {/* 출력 방향은 화면(가로 잠금)을 따른다: 왼쪽·오른쪽 가로 모두 똑바른 가로 영상, 세로로 들면 누운 장면(REC-R21) */}
      <Camera
        style={StyleSheet.absoluteFill}
        isActive={appActive}
        device={device}
        outputs={[videoOutput]}
        orientationSource={CAMERA_ORIENTATION_SOURCE}
        torchMode={torch && hasTorch ? 'on' : 'off'}
        onStarted={() => setReady(true)}
        onStopped={() => setReady(false)}
      />
      <CameraControls
        insets={insets}
        clock={clock}
        topText={topText}
        ready={ready}
        recording={recording}
        elapsedMs={elapsedMs}
        reduceMotion={reduceMotion}
        notice={notice}
        hasTorch={hasTorch}
        torch={torch}
        onClose={onClose}
        onToggleTorch={() => setTorch((t) => !t)}
        onFlip={flip}
        onRecord={press}
      />
    </View>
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
});
