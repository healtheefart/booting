import { useLocalSearchParams, useRouter } from 'expo-router';
import { LoadingView } from '@/components/state';
import { useSession } from '@/src/features/auth';
import { CareDetail, careStrings } from '@/src/features/care';

// 챙겨주기 상세(깊이 3: 탭 → 그룹 홈 [챙겨주기] 목록 → 상세). 화면은 CareDetail이 그린다.
export default function CareDetailScreen() {
  const { id, reminderId } = useLocalSearchParams<{ id: string; reminderId: string }>();
  const router = useRouter();
  const { session } = useSession();
  if (!session) return <LoadingView label={careStrings.common.loading} />;
  return (
    <CareDetail
      reminderId={reminderId}
      myId={session.userId}
      onBack={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/group/[id]', params: { id } }))}
    />
  );
}
