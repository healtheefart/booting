// 리액션·댓글이 붙는 대상. DB의 target_type 3종과 같다.
export type SocialTarget =
  | { type: 'record'; recordId: string }
  | { type: 'message'; messageId: string }
  | { type: 'day_reel'; userId: string; challengeId: string; dayKey: string };

export function targetKey(t: SocialTarget): string {
  switch (t.type) {
    case 'record':
      return `record:${t.recordId}`;
    case 'message':
      return `message:${t.messageId}`;
    case 'day_reel':
      return `day_reel:${t.userId}:${t.challengeId}:${t.dayKey}`;
  }
}

export type RpcTargetArgs = {
  p_target_type: SocialTarget['type'];
  p_target_id: string | null;
  p_reel_user_id: string | null;
  p_reel_challenge_id: string | null;
  p_reel_day_key: string | null;
};

export function toRpcArgs(t: SocialTarget): RpcTargetArgs {
  const none = { p_reel_user_id: null, p_reel_challenge_id: null, p_reel_day_key: null };
  switch (t.type) {
    case 'record':
      return { p_target_type: 'record', p_target_id: t.recordId, ...none };
    case 'message':
      return { p_target_type: 'message', p_target_id: t.messageId, ...none };
    case 'day_reel':
      return {
        p_target_type: 'day_reel',
        p_target_id: null,
        p_reel_user_id: t.userId,
        p_reel_challenge_id: t.challengeId,
        p_reel_day_key: t.dayKey,
      };
  }
}

// select용 컬럼 동등 조건
export function targetFilter(t: SocialTarget): Record<string, string> {
  switch (t.type) {
    case 'record':
      return { target_type: 'record', record_id: t.recordId };
    case 'message':
      return { target_type: 'message', message_id: t.messageId };
    case 'day_reel':
      return {
        target_type: 'day_reel',
        reel_user_id: t.userId,
        reel_challenge_id: t.challengeId,
        reel_day_key: t.dayKey,
      };
  }
}
