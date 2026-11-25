import { SafeAreaView } from 'react-native-safe-area-context';
import { MessageView } from '@/components/state';
import { colors } from '@/components/ui';
import { groupStrings } from '@/src/features/groups';

// 자리만 잡아 둔 화면. 내 기록 목록과 캘린더는 M4에서 만든다.
export default function MyRecordsPlaceholder() {
  const s = groupStrings.myRecords;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <MessageView title={s.soon} body={s.soonBody} />
    </SafeAreaView>
  );
}
