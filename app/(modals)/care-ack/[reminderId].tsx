import { useLocalSearchParams, useRouter } from 'expo-router';
import { LoadingView } from '@/components/state';
import { useSession } from '@/src/features/auth';
import { CareAck, careStrings } from '@/src/features/care';

// 챙겨주기 확인(모달, CARE-R4). 푸시 본문 탭이나 "확인" 버튼(확인 뒤 완료 표시)으로 연다. 화면은 CareAck이 그린다.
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
