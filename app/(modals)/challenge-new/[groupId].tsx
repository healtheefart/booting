import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNotice } from '@/components/notice';
import { AppButton, AppText } from '@/components/ui';
import {
  AlarmEditor,
  alarmStrings,
  emptyAlarmDraft,
  hasAlarms,
  toAlarmSettings,
  useSetChallengeAlarms,
  type AlarmDraft,
} from '@/src/features/challenge-alarms';
import {
  StepBasics,
  StepConfirm,
  StepFields,
  StepLimit,
  StepType,
  WIZARD_STEPS,
  challengeStrings,
  emptyDraft,
  errorMessage,
  toPayload,
  useCreateChallenge,
  validateStep,
  type Draft,
} from '@/src/features/challenges';
import { groupKeys } from '@/src/features/groups';
import { currentDayKey } from '@/src/lib/day-key';
import { lightColors, radius, space, touch } from '@/src/lib/theme';

// 챌린지 만들기(모달, 5단계): ① 종류 ② 제목·기간·목표(아이콘·랭킹 포함) ③ 입력 항목 ④ 기록 제한·챌린지 알림(선택) ⑤ 확인
// (CHL-R1~R5, R14, R15, R19). 한 모달 안에서 단계만 바꾼다(화면 깊이에 세지 않는다). 검증은 편의용이고 최종 판정은 DB
// (create_challenge, set_challenge_alarms)가 한다. 알림은 챌린지를 만든 뒤 따로 저장한다. 알림 저장이 실패해도 챌린지는
// 이미 만들어졌으므로 상세로 가고, 챌린지 고치기에서 다시 정하라고 알린다.
export default function ChallengeNewScreen() {
  const s = challengeStrings.wizard;
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const router = useRouter();
  const create = useCreateChallenge();
  const saveAlarms = useSetChallengeAlarms();
  const notice = useNotice();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [alarms, setAlarms] = useState<AlarmDraft>(emptyAlarmDraft);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [error, setError] = useState<string | null>(null);
  const today = currentDayKey();
  const busy = create.isPending || saveAlarms.isPending;

  const change = (next: Draft) => {
    setDraft(next);
    setError(null);
  };

  const changeAlarms = (next: AlarmDraft) => {
    setAlarms(next);
    setError(null);
  };

  const goNext = () => {
    const message = validateStep(draft, step, groupId, today);
    if (message !== null) {
      setError(message);
      return;
    }
    if (step === 4) {
      const parsed = toAlarmSettings(alarms);
      if (!parsed.ok) {
        setError(parsed.message);
        return;
      }
    }
    setError(null);
    setStep((step + 1) as 2 | 3 | 4 | 5);
  };

  const submit = async () => {
    const message = validateStep(draft, 5, groupId, today);
    if (message !== null) {
      setError(message);
      return;
    }
    const alarmSettings = toAlarmSettings(alarms);
    if (!alarmSettings.ok) {
      setError(alarmSettings.message);
      return;
    }
    setError(null);
    try {
      const id = await create.mutateAsync(toPayload(draft, groupId, today));
      // 그룹 홈의 챌린지 목록을 다시 읽게 한다(그룹 기능의 키).
      void queryClient.invalidateQueries({ queryKey: groupKeys.challenges(groupId) });
      if (hasAlarms(alarmSettings.value)) {
        try {
          await saveAlarms.mutateAsync({ challengeId: id, settings: alarmSettings.value });
        } catch {
          // 챌린지는 이미 만들어졌다. 상세로 가고 알림은 챌린지 고치기에서 다시 정하게 한다.
          notice.show(alarmStrings.createAlarmFailed, 'error');
        }
      }
      router.replace({ pathname: '/challenge/[id]', params: { id } });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex1} behavior="padding">
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <AppText variant="title" accessibilityRole="header" style={styles.flexShrink}>
              {s.title}
            </AppText>
            <AppButton
              label={challengeStrings.common.close}
              accessibilityLabel={s.closeLabel}
              variant="ghost"
              icon="close"
              onPress={() => router.back()}
              style={styles.closeButton}
            />
          </View>
          {/* 단계 칸: 지난 단계와 지금 단계를 채운다. 장식이라 숨기고 아래 "n/5" 문구가 읽힌다. */}
          <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.steps}>
            {Array.from({ length: WIZARD_STEPS }, (_, i) => (
              <View key={i} style={[styles.stepCell, i < step && styles.stepCellDone]} />
            ))}
          </View>
          <AppText variant="caption" color={lightColors.textMuted}>
            {s.stepOf(step, WIZARD_STEPS)}
          </AppText>
          <AppText variant="heading" accessibilityRole="header">
            {s.stepTitles[step - 1]}
          </AppText>
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {step === 1 ? <StepType draft={draft} onChange={change} /> : null}
          {step === 2 ? <StepBasics draft={draft} onChange={change} /> : null}
          {step === 3 ? <StepFields draft={draft} onChange={change} /> : null}
          {step === 4 ? <StepLimit draft={draft} onChange={change} /> : null}
          {step === 4 ? <AlarmEditor value={alarms} onChange={changeAlarms} /> : null}
          {step === 5 ? <StepConfirm draft={draft} today={today} /> : null}
          {error ? (
            <AppText variant="body" color={lightColors.danger} accessibilityRole="alert">
              {error}
            </AppText>
          ) : null}
        </ScrollView>
        <View style={styles.footer}>
          <AppButton
            label={s.prev}
            accessibilityLabel={s.prevLabel}
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setError(null);
              if (step === 1) router.back();
              else setStep((step - 1) as 1 | 2 | 3 | 4);
            }}
            style={styles.flex1}
          />
          {step < WIZARD_STEPS ? (
            <AppButton
              label={s.next}
              accessibilityLabel={s.nextLabel}
              icon="forward"
              onPress={goNext}
              style={styles.flex2}
            />
          ) : (
            <AppButton
              label={busy ? s.creating : s.create}
              accessibilityLabel={s.createLabel}
              icon="check"
              disabled={busy}
              onPress={() => void submit()}
              style={styles.flex2}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  flexShrink: { flexShrink: 1 },
  header: { paddingHorizontal: space.screen, paddingTop: space.lg, paddingBottom: space.sm, gap: space.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  closeButton: { minHeight: touch.min, paddingHorizontal: space.sm },
  steps: { flexDirection: 'row', gap: space.xs },
  stepCell: { flex: 1, height: space.sm, borderRadius: radius.pill, backgroundColor: lightColors.track },
  stepCellDone: { backgroundColor: lightColors.fill },
  content: { paddingHorizontal: space.screen, paddingTop: space.sm, paddingBottom: space.xl, gap: space.lg },
  footer: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.screen, paddingVertical: space.md },
});
