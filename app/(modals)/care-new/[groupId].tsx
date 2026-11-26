import { useLocalSearchParams, useRouter } from 'expo-router';
import { LoadingView } from '@/components/state';
import { useSession } from '@/src/features/auth';
import { CareSendForm, careStrings } from '@/src/features/care';

// 챙겨주기 보내기(모달). 화면은 CareSendForm이 그린다. 다시 알리는 중인 챙겨주기가 있으면 그 상세로 바꿔 연다(CARE-R16).
export default function CareNewScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const router = useRouter();
  const { session } = useSession();
  if (!session) return <LoadingView label={careStrings.common.loading} />;
  return (
    <CareSendForm
      groupId={groupId}
      myId={session.userId}
      onClose={() => router.back()}
      onOpenReminder={(reminderId) =>
        router.replace({ pathname: '/group/[id]/care/[reminderId]', params: { id: groupId, reminderId } })
      }
    />
  );
}
