import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '@/components/back-button';
import { MessageView } from '@/components/state';
import { AppText } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import { chatStrings, Composer, messageBodySchema } from '@/src/features/chat';
import {
  directErrorMessage,
  emptyRoomTitle,
  RoomHeaderTitle,
  useDirectPartner,
  useDirectRoom,
  useFirstSend,
} from '@/src/features/direct';
import { groupStrings } from '@/src/features/groups';
import { NoteComposer, sendNote, useFirstNote } from '@/src/features/notes';
import { getSupabase } from '@/src/lib/supabase';
import { lightColors, space } from '@/src/lib/theme';

// 빈 1대1 방(GRP-R21): 아직 방이 없는 상대와의 1대1 채팅 화면. 열어 보기만 해서는 방을 만들지 않는다.
// 첫 메시지를 보낼 때 ensure_direct_room으로 방을 만들고 그 방에 보낸 뒤, 그 방 채팅 화면으로 바꾼다(replace: 뒤로 가도 이 화면이 남지 않음).
// 보내는 중에는 옮기지 않고, 보내기에 실패하면 이 화면에 문구와 입력한 글이 남는다(useFirstSend).
// 방을 만들 수 없으면(차단·같은 그룹 아님) 이유가 드러나지 않는 같은 문구를 보인다(SOC-R12).
// 사진은 방이 생긴 뒤 그 방에서 보낸다(이 화면의 입력칸에는 [사진]이 없다).
// [쪽지](NOTE-R1): 작성 창을 열기만 해서는 방을 만들지 않고, 보낼 때만 방을 만들어(ensure) 상대에게 보낸 뒤 그 방으로 바꾼다.
// 빠졌으면(NOTE-R9) 창에 이유를 보이고 닫을 때 그 방으로 바꾼다. 방을 만들지 못하면 1대1 방 문구(SOC-R12)를 보인다(useFirstNote).
export default function EmptyDirectRoomScreen() {
  const { userId, name } = useLocalSearchParams<{ userId: string; name?: string }>();
  const router = useRouter();
  const { session } = useSession();
  const myId = session?.userId ?? '';
  const room = useDirectRoom(userId);
  // 이름을 넘겨받지 못했으면 같은 그룹 상대의 프로필에서 읽는다. 볼 수 없으면 "알 수 없는 사용자"
  const partner = useDirectPartner(userId, !name);
  const openRoom = useCallback(
    (roomId: string) => router.replace({ pathname: '/group/[id]', params: { id: roomId, tab: 'chat' } }),
    [router],
  );
  const sender = useFirstSend(userId, myId, openRoom);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const note = useFirstNote({
    ensure: room.ensure,
    send: (roomId, body, recipientIds) => sendNote(getSupabase(), roomId, body, recipientIds),
    open: openRoom,
    errorText: directErrorMessage,
  });
  const title = emptyRoomTitle(name, partner.isError ? null : partner.data);

  // 그 사이 방이 생겼으면(상대가 먼저 보냄) 그 방으로 간다. 보내는 중이면 보내기 결과가 정한다
  useEffect(() => {
    sender.follow(room.roomId);
  }, [room.roomId, sender]);

  const onSend = (body: string): boolean => {
    if (sending || myId === '' || !messageBodySchema.safeParse(body).success) return false;
    setSending(true);
    setError(null);
    void sender.submit(body).then((r) => {
      if (r === null) return;
      // 성공하면 sender가 그 방으로 옮긴다
      setSending(false);
      if (!r.ok) setError(r.message);
    });
    // 보내기가 끝나기 전에는 입력을 지우지 않는다(실패하면 그대로 다시 보낼 수 있게)
    return false;
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.header}>
          <BackButton
            accessibilityLabel={groupStrings.home.backLabel}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/groups'))}
          />
          <View style={styles.flex}>
            <RoomHeaderTitle title={title} muted={false} avatar={{ name: title, uri: null }} />
          </View>
        </View>
        <View style={styles.flex}>
          <MessageView title={chatStrings.empty} />
        </View>
        {error ? (
          <AppText color={lightColors.danger} accessibilityRole="alert" style={styles.error}>
            {error}
          </AppText>
        ) : null}
        <Composer onSend={onSend} onNote={note.start} />
        {note.composing ? (
          <NoteComposer
            direct
            members={[]}
            nameOf={() => title}
            onSend={note.onSend}
            onClose={note.onClose}
            errorText={note.errorText}
          />
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.screen,
    paddingTop: space.md,
    paddingBottom: space.sm,
  },
  error: { paddingHorizontal: space.screen },
});
