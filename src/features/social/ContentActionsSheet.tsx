import { useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppText } from '@/components/ui';
import { cameraColors, lightColors, radius, shadow, space } from '@/src/lib/theme';

import { useBlockUser } from './block/hooks';
import { blockStrings as s } from './block/strings';
import type { ReportSubject } from './report/report-each';
import { ReportSheet } from './report/ReportSheet';
import { reportStrings } from './report/strings';
import { socialStrings } from './strings';

// 콘텐츠를 길게 눌렀을 때 여는 메뉴: [답장](CHAT-R19)·[신고](SOC-R5)·[차단](SOC-R6).
// 내 메시지·안내 메시지는 [답장]·[닫기]만 있다(작성자·신고 대상 없음, 제목 없음).
// 모달이라 화면 깊이에 세지 않는다. 신고는 같은 모달 안에서 사유 고르기(ReportSheet)로 바꿔 그린다.
// 차단은 확인을 받고 한다. 차단당한 사람에게는 알리지 않는다(SOC-R12).
export function ContentActionsSheet({
  userId,
  name,
  report,
  startWithReport = false,
  visible,
  keep,
  onBlocked,
  onReply,
  onClose,
}: {
  /** 작성자. 없으면(시스템 메시지·탈퇴한 사용자) 차단 버튼을 숨긴다 */
  userId: string | null;
  name: string;
  /** 신고할 대상(하루 영상은 그날 클립 id 전부). 없으면 신고 버튼을 숨긴다 */
  report?: ReportSubject;
  /** 메뉴 없이 바로 사유 고르기로 연다(하루 영상 [신고]). 돌아가기는 시트를 닫는다 */
  startWithReport?: boolean;
  visible: boolean;
  /** 차단 뒤 다시 읽지 않을 쿼리 키 접두어(onBlocked가 직접 고친다) */
  keep?: readonly (readonly unknown[])[];
  onBlocked?: (userId: string) => void;
  /** [답장](채팅 메시지). 없으면 버튼을 숨긴다. 누르면 메뉴를 닫는다 */
  onReply?: () => void;
  onClose: () => void;
}) {
  const block = useBlockUser({ keep, onChanged: (id) => onBlocked?.(id) });
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(startWithReport);

  const close = () => {
    setError(null);
    setReporting(startWithReport);
    onClose();
  };

  const doBlock = async (id: string) => {
    setError(null);
    try {
      await block.mutateAsync(id);
      close();
    } catch {
      setError(s.blockFailed);
    }
  };

  const confirmBlock = (id: string) =>
    Alert.alert(s.confirmTitle(name), s.confirmBody, [
      { text: s.cancel, style: 'cancel' },
      { text: s.confirm, style: 'destructive', onPress: () => void doBlock(id) },
    ]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <View style={styles.backdrop}>
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.handle} accessibilityElementsHidden importantForAccessibility="no" />
          {/* 큰 글씨에서 사유 목록·입력창·버튼이 화면을 넘어도 끝까지 닿게 시트 안을 스크롤한다 */}
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {reporting && report ? (
              <ReportSheet
                target={report}
                onDone={close}
                onBack={startWithReport ? close : () => setReporting(false)}
              />
            ) : (
              <>
                {name ? (
                  <AppText variant="heading" accessibilityRole="header">
                    {name}
                  </AppText>
                ) : null}
                {error ? (
                  <AppText variant="caption" color={lightColors.danger} accessibilityRole="alert">
                    {error}
                  </AppText>
                ) : null}
                <View style={styles.actions}>
                  {onReply ? (
                    <AppButton
                      label={socialStrings.reply}
                      accessibilityLabel={socialStrings.replyLabel}
                      variant="secondary"
                      onPress={() => {
                        onReply();
                        close();
                      }}
                    />
                  ) : null}
                  {report ? (
                    <AppButton
                      label={reportStrings.report}
                      accessibilityLabel={reportStrings.reportLabel}
                      variant="secondary"
                      textColor={lightColors.danger}
                      onPress={() => {
                        setError(null);
                        setReporting(true);
                      }}
                    />
                  ) : null}
                  {userId ? (
                    <AppButton
                      label={s.block}
                      accessibilityLabel={s.blockLabel(name)}
                      variant="secondary"
                      textColor={lightColors.danger}
                      disabled={block.isPending}
                      onPress={() => confirmBlock(userId)}
                    />
                  ) : null}
                  <AppButton label={s.close} accessibilityLabel={s.closeLabel} variant="ghost" onPress={close} />
                </View>
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // 시트 뒤 어둠막은 메모 편집 시트와 같은 색(M6-T8)
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: cameraColors.scrim },
  sheet: {
    maxHeight: '90%',
    paddingHorizontal: space.screen,
    paddingTop: space.sm,
    paddingBottom: space.lg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: lightColors.surface,
    ...shadow.raised,
  },
  // 위쪽 손잡이(장식)
  handle: {
    alignSelf: 'center',
    width: space.xxxl - space.sm,
    height: space.xs,
    borderRadius: radius.pill,
    backgroundColor: lightColors.border,
    marginBottom: space.xs,
  },
  body: { gap: space.md },
  actions: { gap: space.sm },
});
