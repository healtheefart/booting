import { useLocalSearchParams, useRouter } from 'expo-router';
import { LoadingView } from '@/components/state';
import { useSession } from '@/src/features/auth';
import { CareAck, careStrings } from '@/src/features/care';

// 챙겨주기 확인(모달, CARE-R4). 푸시로 여는 연결은 Task 9 Step 2에서 한다. 화면은 CareAck이 그린다.
export default function CareAckScreen() {
  const { reminderId } = useLocalSearchParams<{ reminderId: string }>();
  const router = useRouter();
  const { session } = useSession();
  if (!session) return <LoadingView label={careStrings.common.loading} />;
  return (
    <CareAck
      reminderId={reminderId}
      myId={session.userId}
      onClose={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  );
}
