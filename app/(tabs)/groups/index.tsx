import { useRouter } from 'expo-router';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
import { groupStrings, useMyGroups } from '@/src/features/groups';

// 그룹 탭: 내가 멤버인 그룹만 보인다(GRP-R2, RLS가 거른다). 그룹을 누르면 그룹 홈, 만들기는 모달.
export default function GroupsTab() {
  const s = groupStrings;
  const router = useRouter();
  const groups = useMyGroups();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 24, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <AppText size={24} weight="bold" accessibilityRole="header" style={{ flex: 1 }}>
          {s.list.title}
        </AppText>
        <AppButton
          label={s.list.create}
          accessibilityLabel={s.list.createLabel}
          onPress={() => router.push('/group-new')}
        />
      </View>
      {groups.isPending ? (
        <LoadingView label={s.common.loading} />
      ) : groups.isError ? (
        <MessageView
          title={s.common.loadFailed}
          actionLabel={s.common.retry}
          actionA11y={s.common.retryLabel}
          onAction={() => void groups.refetch()}
        />
      ) : groups.data.length === 0 ? (
        <MessageView title={s.list.empty} body={s.list.emptyBody} />
      ) : (
        <FlatList
          data={groups.data}
          keyExtractor={(g) => g.id}
          contentContainerStyle={{ padding: 24, gap: 12 }}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={s.list.itemLabel(item.name)}
              onPress={() => router.push({ pathname: '/group/[id]', params: { id: item.id } })}
              style={{
                minHeight: 64,
                justifyContent: 'center',
                paddingHorizontal: 16,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 12,
              }}
            >
              <AppText size={18} weight="bold">
                {item.name}
              </AppText>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}
