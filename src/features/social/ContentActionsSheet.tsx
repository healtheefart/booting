import { useState } from 'react';
import { Alert, Modal, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton, AppText, colors } from '@/components/ui';

import { useBlockUser } from './block/hooks';
import { blockStrings as s } from './block/strings';
import type { ReportSubject } from './report/report-each';
import { ReportSheet } from './report/ReportSheet';
import { reportStrings } from './report/strings';

// 남의 콘텐츠를 길게 눌렀을 때 여는 메뉴: [신고](SOC-R5)·[차단](SOC-R6).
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
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
        <SafeAreaView style={{ backgroundColor: colors.bg, padding: 16, gap: 12 }}>
          {reporting && report ? (
            <ReportSheet target={report} onDone={close} onBack={startWithReport ? close : () => setReporting(false)} />
          ) : (
            <>
              <AppText size={20} weight="bold" accessibilityRole="header">
                {name}
              </AppText>
              {error ? (
                <AppText size={14} color={colors.error} accessibilityRole="alert">
                  {error}
                </AppText>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {report ? (
                  <AppButton
                    label={reportStrings.report}
                    accessibilityLabel={reportStrings.reportLabel}
                    background={colors.bg}
                    textColor={colors.error}
                    borderColor={colors.error}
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
                    background={colors.bg}
                    textColor={colors.error}
                    borderColor={colors.error}
                    disabled={block.isPending}
                    onPress={() => confirmBlock(userId)}
                  />
                ) : null}
                <AppButton
                  label={s.close}
                  accessibilityLabel={s.closeLabel}
                  background={colors.bg}
                  textColor={colors.primary}
                  borderColor={colors.border}
                  onPress={close}
                />
              </View>
            </>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}
