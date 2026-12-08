import { useVideoPlayer, VideoView } from 'expo-video';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { cameraColors, lightColors, radius, space, touch } from '@/src/lib/theme';

import type { NotePressProps } from './press-props';
import type { NoteDetail } from './queries';
import { noteStrings as s } from './strings';

// 채팅 속 쪽지 답장(CHAT-R16, NOTE-R5, R10, R13). "OO님의 답장" 아래 원래 쪽지 글과 메모, 답장 영상을 보인다.
// 영상은 눌러서 재생한다. 영상 경로가 없으면(1년 보관이 지나 지움) 영상 칸을 그리지 않는다.
// 서명 URL은 화면 글자·레이블·로그에 남기지 않는다. 쪽지 보낸 사람을 내가 차단했으면 쪽지 글을 보이지 않는다(NOTE-R12).
export function NoteReplyMessage({
  message,
  senderName,
  mine = false,
  detail,
  videoUrl,
  hideNoteBody = false,
  pressProps,
}: {
  message: { id: string; sender_id: string | null; note_id?: string | null };
  senderName: string;
  mine?: boolean;
  detail: NoteDetail | undefined;
  videoUrl: string | undefined;
  hideNoteBody?: boolean;
  pressProps?: NotePressProps;
}) {
  const header = s.replyHeader(senderName);
  const row = detail?.recipients.find((r) => r.recipientId === message.sender_id);
  const noteBody = hideNoteBody ? null : (detail?.body ?? null);
  const memo = row?.memo ?? null;
  const label = [header, noteBody, memo].filter((x): x is string => x !== null && x !== '').join(', ');
  return (
    <View style={[styles.wrap, { alignItems: mine ? 'flex-end' : 'flex-start' }]}>
      <Pressable accessible accessibilityLabel={label} {...pressProps} style={styles.card}>
        <AppText variant="caption" color={lightColors.textMuted}>
          {header}
        </AppText>
        {noteBody ? (
          <AppText variant="body" color={lightColors.textMuted} style={styles.shrink}>
            {noteBody}
          </AppText>
        ) : null}
        {memo ? (
          <AppText variant="body" style={styles.shrink}>
            {memo}
          </AppText>
        ) : null}
      </Pressable>
      {row?.videoPath && videoUrl ? <NoteReplyVideo url={videoUrl} /> : null}
    </View>
  );
}

/** 답장 영상 칸. 소리와 함께 처음부터 한 번 재생한다(누를 때마다 처음부터) */
export function NoteReplyVideo({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
  });
  return (
    <View style={styles.video}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls={false}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      />
      {/* 영상 위 전체를 덮는 누름 영역. 영상 뷰가 터치를 가져가지 않게 형제로 둔다 */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={s.playReply}
        onPress={() => player.replay()}
        style={styles.tap}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  card: {
    maxWidth: '85%',
    gap: space.xs,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    backgroundColor: lightColors.surface,
  },
  shrink: { flexShrink: 1 },
  // 가로 답장 영상(기록과 같은 1280×720)이 꽉 차게 16:9 칸에 담는다
  video: {
    width: '85%',
    aspectRatio: 16 / 9,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: cameraColors.stage,
  },
  tap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, minHeight: touch.min },
});
