import { FlatList, StyleSheet, View } from 'react-native';
import { MessageView, SkeletonList } from '@/components/state';
import { AppButton, ListRow } from '@/components/ui';
import { control, lightColors, radius, space } from '@/src/lib/theme';
import { careStatusLabel, formatCareMessage } from './format';
import { useCareList } from './hooks';
import { careStrings } from './strings';
import type { CareListRow } from './types';

// 그룹 홈 [챙겨주기] 탭: 이 그룹에서 내가 보냈거나 받은 챙겨주기(최근 것부터, care_list가 정렬한다, CARE-R7).
// 행은 흰 면 위 ListRow 하나로, 화면 낭독기에는 누구·메시지·상태가 한 번에 읽힌다. 화면 이동은 부르는 쪽(app/)이 한다.
const s = careStrings.list;
const c = careStrings.common;

const who = (r: CareListRow) => (r.role === 'sent' ? s.toName(r.receiver_nickname) : s.fromName(r.sender_nickname));

export function CareList({
  groupId,
  onSend,
  onOpen,
}: {
  groupId: string;
  onSend: () => void;
  onOpen: (reminderId: string) => void;
}) {
  const list = useCareList(groupId);

  return (
    <View style={styles.flex}>
      <View style={styles.actions}>
        <AppButton label={s.send} accessibilityLabel={s.sendLabel} icon="add" onPress={onSend} />
      </View>
      {list.isPending ? (
        <SkeletonList rows={4} label={c.loading} />
      ) : list.isError ? (
        <MessageView
          title={c.loadFailed}
          actionLabel={c.retry}
          actionA11y={c.retryLabel}
          onAction={() => void list.refetch()}
        />
      ) : list.data.length === 0 ? (
        <MessageView title={s.empty} body={s.emptyBody} />
      ) : (
        <FlatList
          data={list.data}
          keyExtractor={(r) => r.reminder_id}
          contentContainerStyle={styles.content}
          renderItem={({ item }) => {
            const message = formatCareMessage(item.message, item.emoji);
            const status = careStatusLabel(item);
            return (
              // 흰 면은 바깥 View가 맡아 ListRow의 눌림 색(surfaceMuted)이 덮이지 않게 한다.
              <View style={styles.card}>
                <ListRow
                  title={message}
                  subtitle={`${who(item)} · ${status}`}
                  accessibilityLabel={s.itemLabel(who(item), message, status)}
                  onPress={() => onOpen(item.reminder_id)}
                  style={styles.row}
                />
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { paddingHorizontal: space.screen, paddingBottom: space.sm },
  content: { padding: space.screen, paddingTop: space.sm, gap: space.md },
  card: {
    backgroundColor: lightColors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: lightColors.border,
    overflow: 'hidden',
  },
  row: { minHeight: control.buttonHeight + space.sm, paddingHorizontal: space.lg },
});
