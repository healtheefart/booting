import { isValidElement, type ReactNode } from 'react';

import { ClipCaption } from '@/components/clip-caption';
import type { ChallengeField } from '@/src/features/challenges';

import { captionParts } from './caption';

// 글자판 보안 확인(M7-T3): 나만 보는 제목·사람 이름이 글자판에 들어가지 않고, 입력값이 로그에 남지 않는다.
// 렌더러 없이 ClipCaption 함수를 직접 불러 요소 트리의 글자만 모은다.

const textOf = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
};

const fields: ChallengeField[] = [
  { key: 'amount', label: '금액', kind: 'number', unit: '원', options: null, required: false, sort_order: 0 },
  { key: 'menu', label: '메뉴', kind: 'text', unit: null, options: null, required: false, sort_order: 1 },
];

describe('글자판 보안(REEL-R4)', () => {
  it('REEL-R4: 개인 제목·사람 이름은 받지도 넣지도 않음', () => {
    const clip = {
      captured_at: '2026-11-22T23:12:30Z',
      values: { amount: 4500, menu: '커피' },
      memo: '오늘도 완주',
      custom_title: '나만 보는 제목',
      display_name: '홍길동',
    };
    const parts = captionParts(clip, fields);
    const secrets = ['나만 보는 제목', '홍길동'];
    for (const v of Object.values(parts)) {
      for (const s of secrets) expect(String(v)).not.toContain(s);
    }
    const all = textOf(ClipCaption({ parts, width: 1280, height: 720 }));
    expect(all).toContain('08:12');
    for (const s of secrets) expect(all).not.toContain(s);
    // 위쪽 글을 넘기지 않으면 위쪽 글도 없다
    expect(parts.topText).toBeNull();
  });

  it('REEL-R4: 글자판을 만들고 그리는 동안 입력값을 로그에 남기지 않음', () => {
    const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;
    const spies = methods.map((m) => jest.spyOn(console, m).mockImplementation(() => undefined));
    try {
      const parts = captionParts(
        { captured_at: '2026-11-22T23:12:30Z', values: { amount: 4500, menu: '커피' }, memo: '오늘도 완주' },
        fields,
      );
      ClipCaption({ parts, width: 1280, height: 720 });
      ClipCaption({ parts: { ...parts, valuesLine: 'x'.repeat(500) }, width: 640, height: 360 });
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
    // 글자판 모듈에는 로그·오류 보고 호출이 없다(입력값·메모가 로그로 새지 않게).
    const fs = jest.requireActual<typeof import('fs')>('fs');
    const path = jest.requireActual<typeof import('path')>('path');
    const root = path.join(__dirname, '..', '..', '..');
    for (const file of ['src/features/reel/caption.ts', 'components/clip-caption.tsx']) {
      const src = fs.readFileSync(path.join(root, file), 'utf8');
      expect(src).not.toMatch(/console\.|Sentry|captureException|captureMessage/);
    }
  });
});
