import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { lightColors } from '@/src/lib/theme';
import { useSession } from '@/src/features/auth';
import {
  RecordCamera,
  RecordForm,
  RecordPreview,
  blockedUntil,
  deleteLocalFile,
  enqueueRecord,
  formatWhen,
  isContextExpired,
  moveVideoIntoQueue,
  recordStrings,
  saveRecord,
  useRecordContext,
  useUploadJobs,
} from '@/src/features/records';

type Clip = { uri: string; durationMs: number; capturedAt: Date };

// 촬영 모달(REC-R1~R6, R15): 카메라 → 미리보기(다시 찍기) → 입력 폼 → 대기열에 저장하고 닫는다.
// 한 모달 안에서 단계만 바꾼다(화면 깊이에 세지 않는다). 저장하면 연 화면으로 돌아가고, 업로드는 대기열이 이어서 한다.
export default function RecordScreen() {
  const s = recordStrings;
  const { challengeId } = useLocalSearchParams<{ challengeId: string }>();
  const router = useRouter();
  const { session } = useSession();
  const query = useRecordContext(challengeId, session?.userId ?? null);
  const jobs = useUploadJobs(session?.userId ?? null, challengeId);
  const [step, setStep] = useState<'camera' | 'preview' | 'form'>('camera');
  const [clip, setClip] = useState<Clip | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 기록 id는 클립을 찍을 때 한 번 정한다. 저장을 다시 시도해도 같은 id라 한 건만 남는다(REC-R6).
  const idRef = useRef<string | null>(null);
  const movedUriRef = useRef<string | null>(null);
  const clipRef = useRef<Clip | null>(null);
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
          setClip({ ...c, capturedAt: new Date() });
          setStep('preview');
        }}
        onClose={close}
      />
    );
  }

  if (step === 'preview') {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: lightColors.background }}>
        <RecordPreview
          uri={clip.uri}
          onRetake={() => {
            void deleteLocalFile(clip.uri).catch(() => undefined);
            setClip(null);
            setStep('camera');
          }}
          onNext={() => setStep('form')}
        />
      </SafeAreaView>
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
        },
      );
      savedRef.current = true;
      router.back();
    } catch {
      setError(s.form.saveFailed);
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: lightColors.background }}>
      <RecordForm
        fields={ctx.fields}
        nonNegativeKey={ctx.nonNegativeKey}
        saving={saving}
        error={error}
        onSubmit={(values) => void onSubmit(values)}
        onBack={() => setStep('preview')}
      />
    </SafeAreaView>
  );
}
