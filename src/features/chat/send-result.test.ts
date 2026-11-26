import { isAlreadySaved } from './send-result';

describe('isAlreadySaved', () => {
  it('CHAT-R2: 실패 시 failed, 다시 보내기에서 23505는 성공', () => {
    expect(isAlreadySaved({ code: '23505', message: 'duplicate key value' })).toBe(true);
    expect(isAlreadySaved({ code: '42501' })).toBe(false);
    expect(isAlreadySaved(new TypeError('Network request failed'))).toBe(false);
    expect(isAlreadySaved(null)).toBe(false);
    expect(isAlreadySaved('23505')).toBe(false);
  });
});
