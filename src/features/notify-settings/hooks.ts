import type { SupabaseClient } from '@supabase/supabase-js';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { useSession } from '@/src/features/auth';
import { getSupabase } from '@/src/lib/supabase';
import { notifyKeys } from './queryKeys';

// 알림 종류별 설정(SOC-R15). 읽기는 profiles 본인 행(다른 사람 행은 RLS가 막는다),
// 쓰기는 RPC set_notify_settings만(칼럼 update 권한 없음). 최종 판정은 DB(push_allowed)가 한다.

export type NotifyValues = { chat: boolean; challenge: boolean; note: boolean };
export type NotifyPatch = Partial<NotifyValues>;

/** 설정을 읽기 전·행이 없을 때의 값(DB 칼럼 기본값과 같다) */
export const NOTIFY_DEFAULTS: NotifyValues = { chat: true, challenge: true, note: true };

const rowSchema = z.object({
  notify_chat: z.boolean(),
  notify_challenge: z.boolean(),
  notify_note: z.boolean(),
});

/** 본인 행의 알림 설정. 행이 없으면 기본값, 서버·네트워크 오류와 모양이 틀린 응답은 던진다. */
export async function fetchNotifySettings(client: SupabaseClient, uid: string): Promise<NotifyValues> {
  const { data, error } = await client
    .from('profiles')
    .select('notify_chat, notify_challenge, notify_note')
    .eq('id', uid)
    .maybeSingle();
  if (error) throw error;
  if (data === null) return NOTIFY_DEFAULTS;
  const row = rowSchema.parse(data);
  return { chat: row.notify_chat, challenge: row.notify_challenge, note: row.notify_note };
}

/** 바뀐 칸만 저장한다. patch에 없는 칸은 null(서버가 그대로 둔다)이라 다른 기기에서 바꾼 칸을 덮어쓰지 않는다. */
export async function saveNotifySettings(client: SupabaseClient, patch: NotifyPatch): Promise<void> {
  const { error } = await client.rpc('set_notify_settings', {
    // 생성된 타입은 null 인자를 표현하지 못한다. 서버는 null을 "그대로 둠"으로 받는다.
    p_chat: (patch.chat ?? null) as boolean,
    p_challenge: (patch.challenge ?? null) as boolean,
    p_note: (patch.note ?? null) as boolean,
  });
  if (error) throw error;
}

/**
 * 낙관적 반영: 바뀐 칸을 바로 바꾸고, 실패하면 그 칸만 되돌리고, 마지막 저장이 끝나면 다시 읽는다.
 * 스위치를 연달아 누르면 저장이 겹친다. 실패한 저장이 다른 칸의 낙관적 값을 지우지 않게 하고,
 * 먼저 끝난 저장이 아직 진행 중인 저장 전 값을 다시 읽어 스위치가 튀지 않게 한다.
 */
export function notifySettingsMutationOptions(
  queryClient: QueryClient,
  uid: string,
  save: (patch: NotifyPatch) => Promise<void>,
) {
  const key = notifyKeys.settings(uid);
  const mutationKey = notifyKeys.save(uid);
  return {
    mutationKey,
    mutationFn: save,
    onMutate: async (patch: NotifyPatch) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<NotifyValues>(key);
      if (previous) queryClient.setQueryData<NotifyValues>(key, { ...previous, ...patch });
      return { previous };
    },
    onError: (_err: unknown, patch: NotifyPatch, context: { previous: NotifyValues | undefined } | undefined) => {
      const previous = context?.previous;
      if (!previous) return;
      // 실패한 patch의 칸만 이전 값으로 되돌린다(다른 저장이 바꾼 칸은 그대로 둔다)
      const reverted: NotifyPatch = {};
      for (const k of Object.keys(patch) as (keyof NotifyValues)[]) reverted[k] = previous[k];
      queryClient.setQueryData<NotifyValues>(key, (current) => ({ ...(current ?? previous), ...reverted }));
    },
    // onSettled 때는 자기 저장도 아직 진행 중으로 센다. 자기 하나뿐일 때만 다시 읽는다.
    onSettled: () =>
      queryClient.isMutating({ mutationKey }) === 1 ? queryClient.invalidateQueries({ queryKey: key }) : undefined,
  };
}

export type NotifySettingsState = NotifyValues & {
  /** 서버에서 설정을 읽었는지(읽기 전에는 기본값을 보여 준다) */
  ready: boolean;
  /** 마지막 저장이 실패했는지(다음 저장을 시작하면 지워진다) */
  failed: boolean;
  /** 바뀐 칸만 저장한다. 화면은 바로 바뀌고, 실패하면 되돌린 뒤 예외를 다시 던진다. */
  set(patch: NotifyPatch): Promise<void>;
};

export function useNotifySettings(): NotifySettingsState {
  const { session } = useSession();
  const uid = session?.userId ?? null;
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: notifyKeys.settings(uid ?? ''),
    queryFn: () => fetchNotifySettings(getSupabase(), uid ?? ''),
    enabled: uid !== null,
  });
  const mutation = useMutation(
    notifySettingsMutationOptions(queryClient, uid ?? '', (patch) => saveNotifySettings(getSupabase(), patch)),
  );
  const values = query.data ?? NOTIFY_DEFAULTS;
  return {
    ...values,
    ready: query.data !== undefined,
    failed: mutation.isError,
    set: async (patch) => {
      await mutation.mutateAsync(patch);
    },
  };
}
