import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { lightColors } from '@/src/lib/theme';
import { useSession } from '@/src/features/auth';
import {
  RecordCamera,
  RecordReview,
  askRetake,
  blockedUntil,
  deleteLocalFile,
  enqueueRecord,
  flowReducer,
  formatWhen,
  initialFlow,
  isContextExpired,
  moveVideoIntoQueue,
  needsLeaveConfirm,
  prefillValues,
  recordStrings,
  rememberLastValues,
  saveRecord,
  useLastValues,
  useRecordContext,
  useUploadJobs,
} from '@/src/features/records';

// 촬영 모달(REC-R1~R6, R15, R18): 카메라 → 한 화면(영상·메모·입력 폼·다시 찍기·저장) → 대기열에 저장하고 닫는다.
// 한 모달 안에서 단계만 바꾼다(화면 깊이에 세지 않는다). 저장하면 연 화면으로 돌아가고, 업로드는 대기열이 이어서 한다.
// 누르는 횟수: 촬영 시작 2번(카드 기록하기 → 촬영), 기록 완료 3번(+ 저장).
export default function RecordScreen() {
  const s = recordStrings;
  const { challengeId } = useLocalSearchParams<{ challengeId: string }>();
  const router = useRouter();
  const { session } = useSession();
  const query = useRecordContext(challengeId, session?.userId ?? null);
  const jobs = useUploadJobs(session?.userId ?? null, challengeId);
  // 지난 입력값(고르기·예/아니요, REC-R19)은 찍는 동안 읽어 두고 한 화면의 처음 값으로 쓴다.
  const lastValues = useLastValues(session?.userId ?? null, challengeId);
  const [flow, dispatch] = useReducer(flowReducer, initialFlow);
  const { step, clip } = flow;
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 기록 id는 클립을 찍을 때 한 번 정한다. 저장을 다시 시도해도 같은 id라 한 건만 남는다(REC-R6).
  const idRef = useRef<string | null>(null);
  const movedUriRef = useRef<string | null>(null);
  const clipRef = useRef<typeof clip>(null);
  const savedRef = useRef(false);
  useEffect(() => {
    clipRef.current = clip;
  }, [clip]);

  // 저장하지 않고 닫으면 찍은 영상 파일을 지운다.
  useEffect(
    () => () => {
      if (savedRef.current) return;
      if (clipRef.current) void deleteLocalFile(clipRef.current.uri).catch(() => undefined);
      if (movedUriRef.current) void deleteLocalFile(movedUriRef.current).catch(() => undefined);
    },
    [],
  );

  // 찍은 뒤 저장 전에는 닫기 버튼·Android 뒤로 키(그리고 모달 끌어내리기)를 가로채 새로 찍을지 묻는다(REC-R4, #207 P-5).
  // [새로 찍기]는 영상을 지우고 카메라로, [취소]는 그대로. 저장이 끝나 닫을 때는 묻지 않는다.
  const toCamera = () => {
    clipRef.current = null;
    movedUriRef.current = null;
    setError(null);
    dispatch({ type: 'retake' });
  };
  // 저장하는 동안에는 묻지 않고 화면을 그대로 둔다(저장이 끝나면 알아서 닫힌다).
  const disablePrevention = usePreventRemove(needsLeaveConfirm(flow, saved), () => {
    if (saving) return;
    askRetake({ alert: Alert.alert, deleteFile: deleteLocalFile, toCamera }, [clip?.uri ?? null, movedUriRef.current]);
  });

  // 받은 지 24시간이 지난 문맥은 오프라인에서 쓰지 않는다(REC-R6, #75). 온라인이면 다시 읽어 바뀐다.
  // 찍기 전(카메라 단계)에만 판정한다. 찍은 뒤 입력하는 도중에 기한을 넘어도 흐름을 끊지 않는다(최종 판정은 DB).
  const expired =
    step === 'camera' && query.data !== undefined && isContextExpired(query.dataUpdatedAt, new Date().getTime());
  const ctx = expired ? null : (query.data ?? null);
  const blocked = useMemo(() => (ctx ? blockedUntil(ctx, jobs, new Date()) : null), [ctx, jobs]);
  const close = () => router.back();

  // 한 번도 읽지 못했는데 오프라인이라 다시 읽기가 멈췄으면 끝없이 돌리지 않고 실패 안내를 보여 준다.
  const pausedWithoutData = (query.isPending || expired) && query.fetchStatus === 'paused';
  if ((query.isPending || expired) && !pausedWithoutData && !query.isError)
    return <LoadingView label={s.common.loading} />;
  if (query.isError || pausedWithoutData) {
    return (
      <MessageView
        title={s.common.loadFailed}
        actionLabel={s.common.retry}
        actionA11y={s.common.retryLabel}
        onAction={() => void query.refetch()}
      />
    );
  }
  if (ctx === null) {
    return (
      <MessageView
        title={s.common.notFound}
        body={s.common.notFoundBody}
        actionLabel={s.common.close}
        actionA11y={s.common.closeLabel}
        onAction={close}
      />
    );
  }
  if (blocked !== null && step === 'camera') {
    return (
      <MessageView
        title={s.limit.title}
        body={s.limit.body(formatWhen(blocked, new Date()))}
        actionLabel={s.limit.ok}
        actionA11y={s.limit.okLabel}
        onAction={close}
      />
    );
  }

  if (step === 'camera' || clip === null) {
    return (
      <RecordCamera
        onClip={(c) => {
          idRef.current = randomUUID();
          dispatch({ type: 'captured', clip: { ...c, capturedAt: new Date() } });
        }}
        onClose={close}
      />
    );
  }

  const onSubmit = async (values: Record<string, unknown>) => {
    const id = idRef.current;
    const userId = session?.userId;
    if (id === null || userId === undefined) return;
    setSaving(true);
    setError(null);
    try {
      await saveRecord(
        {
          // 영상을 옮긴 뒤 대기열 저장이 실패해서 다시 시도하면 이미 옮긴 파일을 쓴다.
          move: async (uri, recordId) => {
            movedUriRef.current ??= await moveVideoIntoQueue(uri, recordId);
            return movedUriRef.current;
          },
          enqueue: enqueueRecord,
        },
        {
          id,
          userId,
          clipUri: clip.uri,
          durationMs: clip.durationMs,
          capturedAt: clip.capturedAt,
          challengeId: ctx.challengeId,
          groupId: ctx.groupId,
          values,
          memo: flow.memo,
        },
      );
      // 기록을 대기열에 저장한 뒤에만 지난 입력값을 남긴다. 실패해도 기록 저장은 막지 않는다(REC-R19).
      void rememberLastValues(userId, ctx.challengeId, ctx.fields, values).catch(() => undefined);
      savedRef.current = true;
      setSaved(true);
      disablePrevention();
      router.back();
    } catch {
      setError(s.form.saveFailed);
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: lightColors.background }}>
      <RecordReview
        uri={clip.uri}
        capturedAt={clip.capturedAt.toISOString()}
        fields={ctx.fields}
        nonNegativeKey={ctx.nonNegativeKey}
        initialValues={prefillValues(ctx.fields, lastValues)}
        memo={flow.memo}
        memoOpen={flow.memoOpen}
        saving={saving}
        error={error}
        onSubmit={(values) => void onSubmit(values)}
        // [다시 찍기]는 직접 고른 것이라 묻지 않고 바로 카메라로 간다.
        onRetake={() => {
          void deleteLocalFile(clip.uri).catch(() => undefined);
          if (movedUriRef.current) void deleteLocalFile(movedUriRef.current).catch(() => undefined);
          toCamera();
        }}
        onClose={close}
        onOpenMemo={() => dispatch({ type: 'openMemo' })}
        onSaveMemo={(memo) => dispatch({ type: 'saveMemo', memo })}
        onCancelMemo={() => dispatch({ type: 'cancelMemo' })}
      />
    </SafeAreaView>
  );
}
