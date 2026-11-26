import { FlatList, Pressable, View } from 'react-native';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
import { careStatusLabel, formatCareMessage } from './format';
import { useCareList } from './hooks';
import { careStrings } from './strings';
import type { CareListRow } from './types';

// 그룹 홈 [챙겨주기] 탭: 이 그룹에서 내가 보냈거나 받은 챙겨주기(최근 것부터, care_list가 정렬한다, CARE-R7).
// 화면 이동은 부르는 쪽(app/)이 한다.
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
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 24, paddingBottom: 8 }}>
        <AppButton label={s.send} accessibilityLabel={s.sendLabel} onPress={onSend} />
      </View>
      {list.isPending ? (
        <LoadingView label={c.loading} />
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
          contentContainerStyle={{ padding: 24, paddingTop: 8, gap: 12 }}
          renderItem={({ item }) => {
            const message = formatCareMessage(item.message, item.emoji);
            const status = careStatusLabel(item);
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={s.itemLabel(who(item), message, status)}
                onPress={() => onOpen(item.reminder_id)}
                style={{
                  minHeight: 64,
                  justifyContent: 'center',
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 12,
                  gap: 2,
                }}
              >
                <AppText size={18} weight="bold">
                  {message}
                </AppText>
                <AppText size={14} color={colors.muted}>
                  {`${who(item)} · ${status}`}
                </AppText>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}
