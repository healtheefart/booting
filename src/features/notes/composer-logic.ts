import { noteBodySchema } from './schema';
import type { NoteSendResult, NoteSkip } from './send';
import { noteStrings as s } from './strings';

// 쪽지 작성 창의 상태와 보내기(NOTE-R1, R3, R9). 화면(NoteComposer)은 이것을 그리기만 한다.

export type NoteDraft = {
  text: string;
  /** 그룹 방에서 [전체]를 골랐다 */
  all: boolean;
  /** 그룹 방에서 고른 사람(현재 멤버 id) */
  picked: string[];
};

export const emptyDraft: NoteDraft = { text: '', all: false, picked: [] };

/** [전체]를 켜고 끈다. 켜면 사람 고르기는 지운다 */
export const toggleAll = (d: NoteDraft): NoteDraft => ({ ...d, all: !d.all, picked: [] });

/** 사람 하나를 고르거나 뺀다. 사람을 고르면 [전체]는 꺼진다 */
export const togglePick = (d: NoteDraft, id: string): NoteDraft => ({
  ...d,
  all: false,
  picked: d.picked.includes(id) ? d.picked.filter((x) => x !== id) : [...d.picked, id],
});

/**
 * 보낼 받는 사람. null이면 "전체"(그룹 방) 또는 상대(1대1 방). undefined면 아직 고르지 않아 보낼 수 없다.
 */
export function draftRecipients(d: NoteDraft, direct: boolean): string[] | null | undefined {
  if (direct || d.all) return null;
  return d.picked.length > 0 ? d.picked : undefined;
}

export const canSendDraft = (d: NoteDraft, direct: boolean): boolean =>
  noteBodySchema.safeParse(d.text).success && draftRecipients(d, direct) !== undefined;

/** 빠진 사람마다 이름과 이유(NOTE-R9) */
export const skippedNotices = (skipped: NoteSkip[], nameOf: (userId: string) => string): string[] =>
  skipped.map((x) =>
    x.reason === 'pending' ? s.skippedPending(nameOf(x.userId)) : s.skippedDailyLimit(nameOf(x.userId)),
  );

/**
 * close: 모두에게 보냈다(창을 닫는다). notice: 남겨 보일 안내. done이면 이미 보냈으니 다시 보내지 않는다.
 */
export type NoteSubmitOutcome = { close: true } | { close: false; notice: string[]; done: boolean };

export async function submitNote(
  d: NoteDraft,
  direct: boolean,
  onSend: (body: string, recipientIds: string[] | null) => Promise<NoteSendResult>,
  nameOf: (userId: string) => string,
  /** 오류 → 문구. 빈 1대1 방은 1대1 방 거절 문구(directErrorMessage)를 넘긴다 */
  errorText: (e: unknown) => string = () => s.sendFailed,
): Promise<NoteSubmitOutcome> {
  const body = noteBodySchema.safeParse(d.text);
  const recipients = draftRecipients(d, direct);
  if (!body.success || recipients === undefined) return { close: false, notice: [], done: false };
  try {
    const r = await onSend(body.data, recipients);
    if (r.skipped.length === 0) return { close: true };
    return { close: false, notice: skippedNotices(r.skipped, nameOf), done: true };
  } catch (e) {
    // 오류 내용(서버 코드)은 화면에 보이지 않고 errorText가 고른 문구만 보인다. 닫힌 방 처리는 onSend를 넘긴 쪽이 한다
    return { close: false, notice: [errorText(e)], done: false };
  }
}
