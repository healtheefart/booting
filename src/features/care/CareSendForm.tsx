import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors, useFontSize, useMaxFontScale } from '@/components/ui';
import { EmojiPickerField } from '@/src/features/challenges';
import { useGroupMembers } from '@/src/features/groups';
import { careReceiverOptions, findSendingTo, parseCount, repeatPreviewOk } from './detail';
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

const inputStyle = {
  minHeight: 56,
  borderWidth: 1,
  borderColor: colors.border,
  borderRadius: 12,
  paddingHorizontal: 16,
  color: colors.text,
} as const;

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
  const fontSize = useFontSize(16);
  const maxFontScale = useMaxFontScale();
  const [error, setError] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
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
      if (result.mayNotReceive) {
        // 보낸 뒤에도 받지 못할 수 있으면 같은 안내를 한 번 더 보여 주고 닫는다(CARE-R13).
        Alert.alert(s.sentTitle, s.mayNotReceive, [{ text: s.ok, onPress: onClose }], { cancelable: false });
      } else {
        onClose();
      }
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
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 24,
        paddingBottom: 8,
      }}
    >
      <AppText size={24} weight="bold" accessibilityRole="header">
        {s.title}
      </AppText>
      <AppButton
        label={c.close}
        accessibilityLabel={s.closeLabel}
        background={colors.bg}
        textColor={colors.primary}
        borderColor={colors.border}
        onPress={onClose}
      />
    </View>
  );

  if (members.isPending || members.isError) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {header}
        <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 8, gap: 20 }} keyboardShouldPersistTaps="handled">
          <Controller
            control={control}
            name="receiverId"
            render={({ field, fieldState }) => (
              <View style={{ gap: 8 }}>
                <AppText weight="bold">{s.receiver}</AppText>
                {receivers.length === 0 ? <AppText color={colors.muted}>{s.noReceivers}</AppText> : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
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
                        style={{
                          minHeight: 48,
                          minWidth: 48,
                          justifyContent: 'center',
                          paddingHorizontal: 16,
                          borderRadius: 24,
                          borderWidth: 1,
                          borderColor: selected ? colors.primary : colors.border,
                          backgroundColor: selected ? colors.primary : colors.bg,
                        }}
                      >
                        <AppText weight="bold" color={selected ? colors.onPrimary : colors.text}>
                          {r.name}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
                {receiverId !== '' && reachable.data === false ? (
                  <AppText color={colors.error} accessibilityRole="alert">
                    {s.mayNotReceive}
                  </AppText>
                ) : null}
                {fieldState.error ? <AppText color={colors.error}>{fieldState.error.message}</AppText> : null}
              </View>
            )}
          />
          <Controller
            control={control}
            name="message"
            render={({ field, fieldState }) => (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <AppText weight="bold">{s.message}</AppText>
                  <AppText color={colors.muted} accessibilityLabel={s.countLabel(count)}>
                    {s.count(count)}
                  </AppText>
                </View>
                <TextInput
                  maxFontSizeMultiplier={maxFontScale}
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  placeholder={s.messagePlaceholder}
                  placeholderTextColor={colors.muted}
                  accessibilityLabel={s.messageLabel}
                  style={[inputStyle, { fontSize }]}
                />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {CARE_MESSAGE_EXAMPLES.map((ex) => (
                    <AppButton
                      key={ex}
                      label={ex}
                      accessibilityLabel={s.exampleLabel(ex)}
                      background={colors.bg}
                      textColor={colors.primary}
                      borderColor={colors.border}
                      onPress={() => setValue('message', ex, { shouldValidate: true })}
                    />
                  ))}
                </View>
                {fieldState.error ? <AppText color={colors.error}>{fieldState.error.message}</AppText> : null}
              </View>
            )}
          />
          <Controller
            control={control}
            name="emoji"
            render={({ field, fieldState }) => (
              <View style={{ gap: 8 }}>
                <EmojiPickerField value={field.value} onChange={field.onChange} />
                {fieldState.error ? <AppText color={colors.error}>{fieldState.error.message}</AppText> : null}
              </View>
            )}
          />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Controller
              control={control}
              name="repeatIntervalMin"
              render={({ field, fieldState }) => (
                <View style={{ flex: 1, gap: 8 }}>
                  <AppText weight="bold">{s.interval}</AppText>
                  <TextInput
                    maxFontSizeMultiplier={maxFontScale}
                    value={Number.isNaN(field.value) ? '' : String(field.value)}
                    onChangeText={(t) => field.onChange(parseCount(t))}
                    onBlur={field.onBlur}
                    keyboardType="number-pad"
                    accessibilityLabel={s.intervalLabel}
                    style={[inputStyle, { fontSize }]}
                  />
                  {fieldState.error ? <AppText color={colors.error}>{fieldState.error.message}</AppText> : null}
                </View>
              )}
            />
            <Controller
              control={control}
              name="maxRepeats"
              render={({ field, fieldState }) => (
                <View style={{ flex: 1, gap: 8 }}>
                  <AppText weight="bold">{s.repeats}</AppText>
                  <TextInput
                    maxFontSizeMultiplier={maxFontScale}
                    value={Number.isNaN(field.value) ? '' : String(field.value)}
                    onChangeText={(t) => field.onChange(parseCount(t))}
                    onBlur={field.onBlur}
                    keyboardType="number-pad"
                    accessibilityLabel={s.repeatsLabel}
                    style={[inputStyle, { fontSize }]}
                  />
                  {fieldState.error ? <AppText color={colors.error}>{fieldState.error.message}</AppText> : null}
                </View>
              )}
            />
          </View>
          {repeatPreviewOk(interval, repeats) ? (
            <AppText color={colors.muted}>{formatRepeat(interval, repeats)}</AppText>
          ) : null}
          {error ? (
            <View style={{ gap: 8 }}>
              <AppText color={colors.error} accessibilityRole="alert">
                {error}
              </AppText>
              {sendingId !== null ? (
                <AppButton
                  label={s.viewSending}
                  accessibilityLabel={s.viewSendingLabel}
                  background={colors.bg}
                  textColor={colors.primary}
                  borderColor={colors.border}
                  onPress={() => onOpenReminder(sendingId)}
                />
              ) : null}
            </View>
          ) : null}
        </ScrollView>
        <View style={{ padding: 24, paddingTop: 8 }}>
          <AppButton
            label={send.isPending ? s.submitting : s.submit}
            accessibilityLabel={s.submitLabel}
            disabled={send.isPending || receivers.length === 0}
            onPress={() => void handleSubmit(submit)()}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
