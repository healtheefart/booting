import { canSendDraft, draftRecipients, emptyDraft, submitNote, toggleAll, togglePick } from './composer-logic';

describe('composer-logic', () => {
  it('NOTE-R1: [전체]와 사람 고르기는 서로를 끈다', () => {
    const picked = togglePick(togglePick(emptyDraft, 'a'), 'b');
    expect(picked).toMatchObject({ all: false, picked: ['a', 'b'] });
    expect(togglePick(picked, 'a').picked).toEqual(['b']);
    const all = toggleAll(picked);
    expect(all).toMatchObject({ all: true, picked: [] });
    expect(togglePick(all, 'c')).toMatchObject({ all: false, picked: ['c'] });
    expect(toggleAll(all).all).toBe(false);
  });

  it('NOTE-R1: 받는 사람은 전체·1대1이면 null, 고른 사람이 없으면 보낼 수 없다', () => {
    expect(draftRecipients(emptyDraft, true)).toBeNull();
    expect(draftRecipients({ ...emptyDraft, all: true }, false)).toBeNull();
    expect(draftRecipients({ ...emptyDraft, picked: ['a'] }, false)).toEqual(['a']);
    expect(draftRecipients(emptyDraft, false)).toBeUndefined();
    expect(canSendDraft({ ...emptyDraft, text: '안녕' }, false)).toBe(false);
    expect(canSendDraft({ ...emptyDraft, text: '  ' }, true)).toBe(false);
    expect(canSendDraft({ ...emptyDraft, text: '안녕' }, true)).toBe(true);
  });

  it('NOTE-R1: 보낼 수 없는 글은 서버를 부르지 않는다', async () => {
    const onSend = jest.fn();
    await expect(submitNote({ ...emptyDraft, text: ' ' }, true, onSend, (x) => x)).resolves.toEqual({
      close: false,
      notice: [],
      done: false,
    });
    expect(onSend).not.toHaveBeenCalled();
  });
});
