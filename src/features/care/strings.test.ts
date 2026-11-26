import { careStrings } from './strings';

// 문구 객체의 모든 문자열(함수는 예시 값으로 불러서)을 모은다.
function allTexts(v: unknown): string[] {
  if (typeof v === 'string') return [v];
  if (typeof v === 'function') return allTexts((v as (...a: unknown[]) => unknown)('엄마', 2, 3));
  if (Array.isArray(v)) return v.flatMap(allTexts);
  if (v && typeof v === 'object') return Object.values(v).flatMap(allTexts);
  return [];
}

describe('careStrings', () => {
  it('CARE-R1, R4, R9, R13, R17, R18: 스펙 문구를 그대로 쓴다', () => {
    expect(careStrings.list.send).toBe('챙겨주기 보내기');
    expect(careStrings.detail.acknowledge).toBe('확인');
    expect(careStrings.ack.acknowledge).toBe('확인');
    expect(careStrings.detail.stop).toBe('이 사람의 챙겨주기 그만 받기');
    expect(careStrings.detail.resume).toBe('다시 받기');
    expect(careStrings.detail.cancel).toBe('취소');
    expect(careStrings.send.mayNotReceive).toBe('알림을 받지 못할 수 있어요');
  });

  it('CARE-R7: 상대 이름과 글자 수 문구를 만든다', () => {
    expect(careStrings.list.toName('엄마')).toBe('엄마님에게');
    expect(careStrings.list.fromName('아들')).toBe('아들님이');
    expect(careStrings.send.count(3)).toBe('3/50');
  });

  it('CARE-R9: 그만 받기 확인 대화상자는 보낸 사람에게 알린다고 말한다', () => {
    expect(careStrings.detail.stopBody('아들')).toBe(
      '이 그룹에서 아들님의 챙겨주기를 더 받지 않아요. 다시 알리는 중인 것도 멈추고, 아들님에게 알려요.',
    );
  });

  it('ADR-0022: 화면 문구에 일정 말(요일·시각·매일)을 쓰지 않는다', () => {
    const texts = allTexts(careStrings);
    expect(texts.length).toBeGreaterThan(20);
    for (const t of texts) expect(t).not.toMatch(/요일|매일|매주|시각|[0-9]\s*시(?!간)|오전|오후/);
  });

  it('QUALITY: 버튼마다 접근성 레이블 문구가 비어 있지 않다', () => {
    const labels = Object.entries(careStrings).flatMap(([, group]) =>
      Object.entries(group as Record<string, unknown>)
        .filter(([k]) => k.endsWith('Label'))
        .flatMap(([, v]) => allTexts(v)),
    );
    expect(labels.length).toBeGreaterThan(5);
    for (const l of labels) expect(l.trim().length).toBeGreaterThan(0);
  });
});
