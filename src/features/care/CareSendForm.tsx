import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNotice } from '@/components/notice';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, AppTextInput } from '@/components/ui';
import { EmojiPickerField } from '@/src/features/challenges';
import { useGroupMembers } from '@/src/features/groups';
import { lightColors, radius, space, touch } from '@/src/lib/theme';
import { careReceiverOptions, findSendingTo, finishSend, onceOnly, parseCount, repeatPreviewOk } from './detail';
import { careErrorText, isCareError } from './errors';
import { formatRepeat } from './format';
import { useCareList, useReceiverReachable, useSendCare } from './hooks';
import { sendCareSchema, type SendCareInput } from './schema';
import { CARE_MESSAGE_EXAMPLES, careStrings } from './strings';

// 챙겨주기 보내기 모달(CARE-R1, R11~R13, R15, R16). 검증은 편의용이고 최종 판정은 send_care(DB)가 한다.
// 기본값 10분·3회는 사용자 스토리("10분마다 최대 3번")를 따른다. 화면 이동은 부르는 쪽(app/)이 한다.
const s = careStrings.send;
const c = careStrings.common;

const DEFAULTS: SendCareInput = { receiverId: '', message: '', emoji: null, repeatIntervalMin: 10, maxRepeats: 3 };

export function CareSendForm({
  groupId,
  myId,
  onClose,
  onOpenReminder,
}: {
  groupId: string;
  myId: string;
  onClose: () => void;
  onOpenReminder: (reminderId: string) => void;
}) {
  const members = useGroupMembers(groupId);
  const list = useCareList(groupId);
  const send = useSendCare(groupId);
  const notice = useNotice();
  const [error, setError] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  // 보낸 뒤 안내가 떠 있는 동안 다시 보내지 않게 하고, [닫기]와 안내 확인이 겹쳐도 한 번만 닫는다.
  // Android 뒤로 가기로 이미 닫혔으면(화면이 사라짐) 안내를 확인해도 더 닫지 않는다.
  const [sent, setSent] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [closeOnce] = useState(() => onceOnly(onClose));
  const close = () => {
    if (mounted.current) closeOnce();
  };
  const { control, handleSubmit, setValue } = useForm<SendCareInput>({
    resolver: zodResolver(sendCareSchema),
    defaultValues: DEFAULTS,
  });
  const receiverId = useWatch({ control, name: 'receiverId' });
  const message = useWatch({ control, name: 'message' });
  const interval = useWatch({ control, name: 'repeatIntervalMin' });
  const repeats = useWatch({ control, name: 'maxRepeats' });
  const reachable = useReceiverReachable(groupId, receiverId === '' ? null : receiverId);
  const count = [...message].length;

  const submit = async (values: SendCareInput) => {
    setError(null);
    setSendingId(null);
    try {
      const result = await send.mutateAsync(values);
      setSent(true);
      // 보낸 뒤에도 받지 못할 수 있으면 같은 안내를 확인이 필요한 화면 안 안내로 보이고, 확인한 뒤 닫는다(CARE-R13).
      finishSend(result, { show: notice.show, onClose: close });
    } catch (e) {
      setError(careErrorText(e));
      if (isCareError(e, 'care_already_sending')) {
        // 다시 알리는 중인 챙겨주기를 찾아 취소할 수 있게 안내한다(CARE-R16). 다른 그룹에서 보낸 것이면 문구만.
        const fresh = await list.refetch();
        setSendingId(findSendingTo(fresh.data ?? [], values.receiverId));
      }
    }
  };

  // 제목·닫기는 멤버를 불러오는 중이거나 실패해도 보인다.
  const header = (
    <View style={styles.header}>
      <AppText variant="title" accessibilityRole="header" style={styles.flexShrink}>
        {s.title}
      </AppText>
      <AppButton label={c.close} accessibilityLabel={s.closeLabel} variant="ghost" icon="close" onPress={close} />
    </View>
  );

  if (members.isPending || members.isError) {
    return (
      <SafeAreaView style={styles.screen}>
        {header}
        {members.isPending ? (
          <LoadingView label={c.loading} />
        ) : (
          <MessageView
            title={c.loadFailed}
            actionLabel={c.retry}
            actionA11y={c.retryLabel}
            onAction={() => void members.refetch()}
          />
        )}
      </SafeAreaView>
    );
  }
  const receivers = careReceiverOptions(members.data, myId);

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding" automaticOffset>
        {header}
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Controller
            control={control}
            name="receiverId"
            render={({ field, fieldState }) => (
              <View style={styles.field}>
                <AppText variant="label">{s.receiver}</AppText>
                {receivers.length === 0 ? (
                  <AppText variant="body" color={lightColors.textMuted}>
                    {s.noReceivers}
                  </AppText>
                ) : null}
                <View style={styles.wrapRow}>
                  {receivers.map((r) => {
                    const selected = field.value === r.id;
                    return (
                      <Pressable
                        key={r.id}
                        accessibilityRole="radio"
                        accessibilityLabel={s.receiverLabel(r.name)}
                        accessibilityState={{ selected }}
                        onPress={() => {
                          field.onChange(r.id);
                          setError(null);
                          setSendingId(null);
                        }}
                        style={({ pressed }) => [
                          styles.chip,
                          selected ? styles.chipSelected : pressed && styles.chipPressed,
                        ]}
                      >
                        <AppText variant="label" color={selected ? lightColors.onAccent : lightColors.text}>
                          {r.name}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
                {receiverId !== '' && reachable.data === false ? (
                  <AppText variant="body" color={lightColors.danger} accessibilityRole="alert">
                    {s.mayNotReceive}
                  </AppText>
                ) : null}
                {fieldState.error ? (
                  <AppText variant="caption" color={lightColors.danger}>
                    {fieldState.error.message}
                  </AppText>
                ) : null}
              </View>
            )}
          />
          <Controller
            control={control}
            name="message"
            render={({ field, fieldState }) => (
              <View style={styles.field}>
                <AppTextInput
                  label={s.message}
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  placeholder={s.messagePlaceholder}
                  accessibilityLabel={s.messageLabel}
                  error={fieldState.error?.message}
                />
                <AppText
                  variant="caption"
                  color={lightColors.textMuted}
                  accessibilityLabel={s.countLabel(count)}
                  style={styles.count}
                >
                  {s.count(count)}
                </AppText>
                <View style={styles.wrapRow}>
                  {CARE_MESSAGE_EXAMPLES.map((ex) => (
                    <AppButton
                      key={ex}
                      label={ex}
                      accessibilityLabel={s.exampleLabel(ex)}
                      variant="secondary"
                      onPress={() => setValue('message', ex, { shouldValidate: true })}
                    />
                  ))}
                </View>
              </View>
            )}
          />
          <Controller
            control={control}
            name="emoji"
            render={({ field, fieldState }) => (
              <View style={styles.field}>
                <EmojiPickerField value={field.value} onChange={field.onChange} label={s.emojiLabel} />
                {fieldState.error ? (
                  <AppText variant="caption" color={lightColors.danger}>
                    {fieldState.error.message}
                  </AppText>
                ) : null}
              </View>
            )}
          />
          <View style={styles.pair}>
            <Controller
              control={control}
              name="repeatIntervalMin"
              render={({ field, fieldState }) => (
                <View style={styles.flex}>
                  <AppTextInput
                    label={s.interval}
                    value={Number.isNaN(field.value) ? '' : String(field.value)}
                    onChangeText={(t) => field.onChange(parseCount(t))}
                    onBlur={field.onBlur}
                    keyboardType="number-pad"
                    accessibilityLabel={s.intervalLabel}
                    error={fieldState.error?.message}
                  />
                </View>
              )}
            />
            <Controller
              control={control}
              name="maxRepeats"
              render={({ field, fieldState }) => (
                <View style={styles.flex}>
                  <AppTextInput
                    label={s.repeats}
                    value={Number.isNaN(field.value) ? '' : String(field.value)}
                    onChangeText={(t) => field.onChange(parseCount(t))}
                    onBlur={field.onBlur}
                    keyboardType="number-pad"
                    accessibilityLabel={s.repeatsLabel}
                    error={fieldState.error?.message}
                  />
                </View>
              )}
            />
          </View>
          {repeatPreviewOk(interval, repeats) ? (
            <AppText variant="body" color={lightColors.textMuted}>
              {formatRepeat(interval, repeats)}
            </AppText>
          ) : null}
          {error ? (
            <View style={styles.field}>
              <AppText variant="body" color={lightColors.danger} accessibilityRole="alert">
                {error}
              </AppText>
              {sendingId !== null ? (
                <AppButton
                  label={s.viewSending}
                  accessibilityLabel={s.viewSendingLabel}
                  variant="secondary"
                  onPress={() => onOpenReminder(sendingId)}
                />
              ) : null}
            </View>
          ) : null}
        </ScrollView>
        <View style={styles.footer}>
          <AppButton
            label={send.isPending ? s.submitting : s.submit}
            accessibilityLabel={s.submitLabel}
            disabled={send.isPending || sent || receivers.length === 0}
            onPress={() => void handleSubmit(submit)()}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingHorizontal: space.screen,
    paddingTop: space.md,
    paddingBottom: space.sm,
  },
  content: { padding: space.screen, paddingTop: space.sm, gap: space.xl },
  field: { gap: space.sm },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: touch.min + space.xs,
    minWidth: touch.min,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: lightColors.border,
    backgroundColor: lightColors.surface,
  },
  chipSelected: { borderColor: lightColors.accent, backgroundColor: lightColors.accent },
  chipPressed: { backgroundColor: lightColors.surfaceMuted },
  count: { alignSelf: 'flex-end' },
  pair: { flexDirection: 'row', gap: space.md },
  footer: { paddingHorizontal: space.screen, paddingTop: space.sm, paddingBottom: space.lg },
});
