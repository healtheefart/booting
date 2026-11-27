import { shareInviteViaKakao } from './kakao-native';

const mockInit = jest.fn();
const mockShare = jest.fn();
jest.mock('@react-native-kakao/core', () => ({ initializeKakaoSDK: (k: string) => mockInit(k) }), { virtual: true });
jest.mock('@react-native-kakao/share', () => ({ shareFeedTemplate: (a: unknown) => mockShare(a) }), { virtual: true });

const OLD = process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;
afterEach(() => {
  if (OLD === undefined) delete process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;
  else process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY = OLD;
  jest.clearAllMocks();
});

describe('shareInviteViaKakao', () => {
  it('GRP-R5: 키가 있으면 SDK를 초기화하고 피드 템플릿을 공유한다', async () => {
    process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY = 'k123';
    await expect(shareInviteViaKakao('그룹', 'https://x.example/invite/aB3dE5fG7hJ9')).resolves.toBe(true);
    expect(mockInit).toHaveBeenCalledWith('k123');
    expect(mockShare).toHaveBeenCalledWith(
      expect.objectContaining({ template: expect.objectContaining({ buttons: expect.any(Array) }) }),
    );
  });

  it('GRP-R5: 키가 없으면 보내지 않고 false', async () => {
    delete process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;
    await expect(shareInviteViaKakao('그룹', 'https://x.example/invite/aB3dE5fG7hJ9')).resolves.toBe(false);
    expect(mockShare).not.toHaveBeenCalled();
  });
});
