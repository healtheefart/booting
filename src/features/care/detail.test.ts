import {
  careDetailActions,
  careReceiverOptions,
  findSendingTo,
  finishSend,
  formatSentAt,
  nicknameOrUnknown,
  onceOnly,
  parseCount,
  repeatPreviewOk,
} from './detail';
import { careStrings } from './strings';
import type { CareListRow } from './types';

const base: CareListRow = {
  reminder_id: 'r1',
  role: 'received',
  sender_id: 's',
  receiver_id: 'me',
  sender_nickname: '아들',
  receiver_nickname: '엄마',
  message: '약 드세요',
  emoji: null,
  repeat_interval_min: 10,
  max_repeats: 3,
  sent_count: 1,
  status: 'sending',
  created_at: '2026-11-27T01:00:00Z',
  acknowledged_at: null,
};

const NONE = { canAcknowledge: false, canStop: false, canResume: false, canCancel: false };

describe('careDetailActions', () => {
  it('CARE-R4: 받은 것이 다시 알리는 중이고 확인 전이면 확인 버튼', () => {
    expect(careDetailActions({ row: base, stopped: false }).canAcknowledge).toBe(true);
  });

  it('CARE-R4: missed여도 확인하지 않았으면 확인 버튼', () => {
    expect(careDetailActions({ row: { ...base, status: 'missed' }, stopped: false }).canAcknowledge).toBe(true);
  });

  it('CARE-R4: 확인했거나 취소된 것은 확인 버튼이 없다', () => {
    const acked = { ...base, status: 'acknowledged' as const, acknowledged_at: '2026-11-27T01:05:00Z' };
    expect(careDetailActions({ row: acked, stopped: false }).canAcknowledge).toBe(false);
    expect(careDetailActions({ row: { ...base, status: 'canceled' }, stopped: false }).canAcknowledge).toBe(false);
    const lateAcked = { ...base, status: 'missed' as const, acknowledged_at: '2026-11-27T02:00:00Z' };
    expect(careDetailActions({ row: lateAcked, stopped: false }).canAcknowledge).toBe(false);
  });

  it('CARE-R9/R17: 그만 받는 중이면 다시 받기, 아니면 그만 받기', () => {
    expect(careDetailActions({ row: base, stopped: false })).toMatchObject({ canStop: true, canResume: false });
    expect(careDetailActions({ row: base, stopped: true })).toMatchObject({ canStop: false, canResume: true });
  });

  it('CARE-R9/R17: 끝난 챙겨주기 상세에서도 그만 받기·다시 받기를 할 수 있다', () => {
    const acked = { ...base, status: 'acknowledged' as const, acknowledged_at: '2026-11-27T01:05:00Z' };
    expect(careDetailActions({ row: acked, stopped: false }).canStop).toBe(true);
    expect(careDetailActions({ row: acked, stopped: true }).canResume).toBe(true);
  });

  it('CARE-R18: 받은 것에는 취소가 없다', () => {
    expect(careDetailActions({ row: base, stopped: false }).canCancel).toBe(false);
  });

  it('CARE-R18: 보낸 것이 다시 알리는 중일 때만 취소', () => {
    const sent = { ...base, role: 'sent' as const };
    expect(careDetailActions({ row: sent, stopped: false })).toEqual({ ...NONE, canCancel: true });
    for (const status of ['acknowledged', 'missed', 'canceled'] as const) {
      expect(careDetailActions({ row: { ...sent, status }, stopped: false })).toEqual(NONE);
    }
  });

  it('CARE-R4/R9: 보낸 것에는 받은 것 버튼이 없다(그만 받는 중 값과 상관없이)', () => {
    const sent = { ...base, role: 'sent' as const, status: 'missed' as const };
    expect(careDetailActions({ row: sent, stopped: true })).toEqual(NONE);
  });
});

describe('findSendingTo', () => {
  const sent = { ...base, role: 'sent' as const, sender_id: 'me', receiver_id: 'mom' };

  it('CARE-R16: 다시 알리는 중인 내 챙겨주기를 받는 사람으로 찾는다', () => {
    const rows: CareListRow[] = [
      { ...sent, reminder_id: 'old', status: 'missed' },
      { ...sent, reminder_id: 'other', receiver_id: 'dad' },
      { ...base, reminder_id: 'got', sender_id: 'mom', receiver_id: 'me' },
      { ...sent, reminder_id: 'now' },
    ];
    expect(findSendingTo(rows, 'mom')).toBe('now');
  });

  it('CARE-R16: 없으면 null(다른 그룹에서 보낸 것은 이 목록에 없다)', () => {
    expect(findSendingTo([{ ...sent, status: 'canceled' }], 'mom')).toBeNull();
    expect(findSendingTo([], 'mom')).toBeNull();
  });
});

describe('careReceiverOptions', () => {
  it('CARE-R1: 나와 나간 멤버를 빼고 받는 사람 목록을 만든다', () => {
    const members = [
      { user_id: 'me', role: 'owner' as const, nickname: '나', left_at: null, avatar_url: null },
      { user_id: 'mom', role: 'member' as const, nickname: '엄마', left_at: null, avatar_url: null },
      { user_id: 'gone', role: 'member' as const, nickname: '삼촌', left_at: '2026-11-01T00:00:00Z', avatar_url: null },
      { user_id: 'x', role: 'member' as const, nickname: null, left_at: null, avatar_url: null },
    ];
    expect(careReceiverOptions(members, 'me')).toEqual([
      { id: 'mom', name: '엄마' },
      { id: 'x', name: '알 수 없음' },
    ]);
  });
});

describe('parseCount', () => {
  it('CARE-R12: 숫자만 남기고, 비우면 NaN(스키마가 범위 오류로 막는다)', () => {
    expect(parseCount('10')).toBe(10);
    expect(parseCount('1a5')).toBe(15);
    expect(parseCount('')).toBeNaN();
    expect(parseCount('-')).toBeNaN();
  });
});

describe('formatSentAt', () => {
  it('CARE-R7: 보낸 때를 KST 날짜와 오전·오후 시각으로 보여 준다', () => {
    expect(formatSentAt('2026-11-27T01:05:00Z')).toBe('11월 27일 오전 10:05');
    expect(formatSentAt('2026-11-27T15:30:00Z')).toBe('11월 28일 오전 12:30');
  });

  it('CARE-R7: 읽을 수 없는 값이면 빈 문자열', () => {
    expect(formatSentAt('nope')).toBe('');
  });
});

describe('repeatPreviewOk', () => {
  it('CARE-R12: 간격 1~60분, 횟수 1~10회일 때만 미리보기를 보여 준다', () => {
    expect(repeatPreviewOk(1, 1)).toBe(true);
    expect(repeatPreviewOk(60, 10)).toBe(true);
    expect(repeatPreviewOk(0, 3)).toBe(false);
    expect(repeatPreviewOk(61, 3)).toBe(false);
    expect(repeatPreviewOk(10, 0)).toBe(false);
    expect(repeatPreviewOk(10, 11)).toBe(false);
    expect(repeatPreviewOk(Number.NaN, 3)).toBe(false);
    expect(repeatPreviewOk(10, 2.5)).toBe(false);
  });
});

describe('nicknameOrUnknown', () => {
  it('CARE-R7: 닉네임을 볼 수 없으면 DB nickname_of()와 같은 대체 이름', () => {
    expect(nicknameOrUnknown('엄마')).toBe('엄마');
    expect(nicknameOrUnknown(null)).toBe('알 수 없음');
    expect(nicknameOrUnknown(undefined)).toBe('알 수 없음');
  });
});

describe('finishSend', () => {
  it('CARE-R13: 받지 못할 수 있으면 같은 안내를 확인이 필요한 안내로 보이고 확인 뒤 닫는다', () => {
    const show = jest.fn();
    const onClose = jest.fn();
    finishSend({ mayNotReceive: true }, { show, onClose });
    expect(onClose).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledTimes(1);
    const [message, tone, options] = show.mock.calls[0] as [string, string, { onDismiss: () => void }];
    expect(message).toBe(`${careStrings.send.sentTitle}\n${careStrings.send.mayNotReceive}`);
    expect(tone).toBe('info');
    options.onDismiss();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('CARE-R13: 받을 수 있으면 안내 없이 바로 닫는다', () => {
    const show = jest.fn();
    const onClose = jest.fn();
    finishSend({ mayNotReceive: false }, { show, onClose });
    expect(show).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('onceOnly', () => {
  it('CARE-R13: 닫기와 안내 확인이 겹쳐도 화면은 한 번만 닫는다', () => {
    const onClose = jest.fn();
    const close = onceOnly(onClose);
    close();
    close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
