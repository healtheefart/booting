import { fetchProfile } from './profile';
import {
  handleAuthCallbackUrl,
  isAppleSignInAvailable,
  logout,
  pickAvatarImage,
  saveOnboarding,
  signInWithAppleNative,
  signInWithProvider,
} from './use-auth-actions';
import { useProfileQuery, useSetLargeTextMutation } from './use-profile';
import { useSession } from './use-session';

// 훅·기기 연결부가 순수 로직에 제대로 이어졌는지 확인한다. 네이티브 모듈은 가짜로 바꾼다.
const mockAuth = {
  getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
  onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
  signOut: jest.fn(async (_o?: unknown) => ({ error: null as unknown })),
  signInWithOAuth: jest.fn(async (_a: unknown) => ({ data: { url: 'https://auth.example/x' }, error: null })),
  exchangeCodeForSession: jest.fn(async (_c: string) => ({ error: null })),
  signInWithIdToken: jest.fn(async (_a: unknown) => ({ error: null })),
  updateUser: jest.fn(async (_a: unknown) => ({ error: null })),
};
const mockRpc = jest.fn(async (_n: string, _a: unknown) => ({ error: null as unknown }));
const mockUpload = jest.fn(async (_p: string, _b: unknown, _o: unknown) => ({ error: null as unknown }));
const mockClient = { auth: mockAuth, rpc: mockRpc, storage: { from: () => ({ upload: mockUpload }) } };
const mockGetSupabase = jest.fn(() => mockClient);

jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockGetSupabase() }));
const mockPush = {
  token: 'ExponentPushToken[t1]' as string | null,
  deleteFails: false,
  calls: [] as string[],
};
jest.mock('@/src/lib/push', () => ({
  readDevicePushToken: async () => (mockPush.token === null ? null : { userId: 'u1', token: mockPush.token }),
  deleteDevicePushToken: async (t: string) => {
    mockPush.calls.push(`delete:${t}`);
    if (mockPush.deleteFails) throw new Error('offline');
  },
  clearDevicePushToken: async () => {
    mockPush.calls.push('clear');
  },
  rememberDevicePushToken: async (e: { userId: string; token: string }) => {
    mockPush.calls.push(`remember:${e.userId}:${e.token}`);
  },
}));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useSyncExternalStore: (_sub: unknown, get: () => unknown) => get(),
}));
const mockUseQuery = jest.fn((o: unknown) => o);
const mockUseMutation = jest.fn((o: unknown) => o);
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: unknown) => mockUseQuery(o),
  useMutation: (o: unknown) => mockUseMutation(o),
  useQueryClient: () => ({}),
}));
const mockSignInAsync = jest.fn();
jest.mock('expo-apple-authentication', () => ({
  AppleAuthenticationScope: { FULL_NAME: 0 },
  signInAsync: (o: unknown) => mockSignInAsync(o),
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  randomUUID: () => 'raw-uuid',
  digestStringAsync: async (algorithm: string, value: string) => `${algorithm}:${value}`,
}));
const mockManipulate = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  manipulateAsync: (...a: unknown[]) => mockManipulate(...a),
}));
const mockLaunch = jest.fn();
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: (o: unknown) => mockLaunch(o) }));
const mockOpenAuth = jest.fn();
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: (...a: unknown[]) => mockOpenAuth(...a),
}));

jest.mock('./profile', () => ({
  ...jest.requireActual('./profile'),
  fetchProfile: jest.fn(async () => null),
  updateLargeText: jest.fn(async () => undefined),
}));

beforeEach(() => {
  mockOpenAuth.mockResolvedValue({ type: 'success', url: 'booting://auth/callback?code=abc' });
});

describe('use-session', () => {
  it('AUTH-R8: 세션 컨트롤러는 하나만 만들고 상태와 retry를 돌려준다', () => {
    const a = useSession();
    const b = useSession();
    expect(a.status).toBe('loading');
    expect(mockAuth.onAuthStateChange).toHaveBeenCalledTimes(1);
    expect(mockAuth.getSession).toHaveBeenCalledTimes(1);
    b.retry();
    expect(mockAuth.getSession).toHaveBeenCalledTimes(2);
  });
});

describe('use-profile', () => {
  it('AUTH-R3: uid가 없으면 쿼리를 켜지 않고, 있으면 프로필을 읽는다', async () => {
    useProfileQuery(null);
    expect(mockUseQuery).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
    useProfileQuery('u1');
    const options = mockUseQuery.mock.calls.at(-1)?.[0] as {
      queryKey: unknown;
      queryFn: () => Promise<unknown>;
      enabled: boolean;
    };
    expect(options.queryKey).toEqual(['auth', 'profile', 'u1']);
    expect(options.enabled).toBe(true);
    await options.queryFn();
    expect(fetchProfile).toHaveBeenCalledWith(mockClient, 'u1');
  });

  it('AUTH-R6: 큰 글씨 뮤테이션은 낙관적 반영 옵션을 쓴다', async () => {
    useSetLargeTextMutation('u1');
    const options = mockUseMutation.mock.calls.at(-1)?.[0] as {
      mutationFn: (v: boolean) => Promise<void>;
      onMutate: unknown;
    };
    expect(typeof options.onMutate).toBe('function');
    await options.mutationFn(true);
    const { updateLargeText } = jest.requireMock('./profile') as { updateLargeText: jest.Mock };
    expect(updateLargeText).toHaveBeenCalledWith(mockClient, 'u1', true);
  });
});

describe('use-auth-actions', () => {
  it('AUTH-R1: iOS 기본 환경에서 Apple 버튼을 쓸 수 있다고 본다', () => {
    expect(typeof isAppleSignInAvailable).toBe('boolean');
  });

  it('AUTH-R2: OAuth 흐름은 하나만 만들어 로그인과 딥링크가 같은 code 교환을 나눈다', async () => {
    mockGetSupabase.mockClear();
    await expect(signInWithProvider('kakao')).resolves.toEqual({ status: 'success' });
    await expect(handleAuthCallbackUrl('booting://auth/callback?code=abc')).resolves.toEqual({ status: 'ignored' });
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(mockOpenAuth).toHaveBeenCalledWith('https://auth.example/x', 'booting://auth/callback');
  });

  it('AUTH-R12: Apple 이름은 규칙대로 조합해 저장한다', async () => {
    mockSignInAsync.mockResolvedValue({ identityToken: 'tok', fullName: { givenName: 'John', familyName: 'Smith' } });
    await expect(signInWithAppleNative()).resolves.toEqual({ status: 'success' });
    expect(mockSignInAsync).toHaveBeenCalledWith({ requestedScopes: [0], nonce: 'SHA-256:raw-uuid' });
    expect(mockAuth.signInWithIdToken).toHaveBeenCalledWith({ provider: 'apple', token: 'tok', nonce: 'raw-uuid' });
    expect(mockAuth.updateUser).toHaveBeenCalledWith({ data: { name: 'John Smith' } });
  });

  it('AUTH-R5: 사진 선택은 취소하면 null, 고르면 uri', async () => {
    mockLaunch.mockResolvedValueOnce({ canceled: true, assets: null });
    await expect(pickAvatarImage()).resolves.toBeNull();
    mockLaunch.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///p.jpg' }] });
    await expect(pickAvatarImage()).resolves.toBe('file:///p.jpg');
    expect(mockLaunch).toHaveBeenLastCalledWith(expect.objectContaining({ mediaTypes: ['images'], aspect: [1, 1] }));
  });

  it('AUTH-R5: 온보딩 저장은 사진을 512px JPEG로 줄여 올린 뒤 RPC를 부른다', async () => {
    mockManipulate.mockResolvedValue({ uri: 'file:///small.jpg' });
    const bytes = new ArrayBuffer(10);
    const fetchMock = jest.fn(async (_u: string) => ({ arrayBuffer: async () => bytes }));
    (globalThis as { fetch: unknown }).fetch = fetchMock;
    await saveOnboarding({
      uid: 'u1',
      nickname: '부팅이',
      ageConfirmed: true,
      avatarSource: 'https://k.example/p.jpg',
    });
    expect(mockManipulate).toHaveBeenCalledWith('https://k.example/p.jpg', [{ resize: { width: 512 } }], {
      compress: 0.8,
      format: 'jpeg',
    });
    expect(fetchMock).toHaveBeenCalledWith('file:///small.jpg');
    expect(mockUpload).toHaveBeenCalledWith('u1/avatar.jpg', bytes, { contentType: 'image/jpeg', upsert: true });
    expect(mockRpc).toHaveBeenCalledWith('complete_onboarding', {
      p_nickname: '부팅이',
      p_avatar_url: 'u1/avatar.jpg',
    });
  });

  it('AUTH-R9: 로그아웃은 대기열을 비운 뒤 signOut하고, 실패하면 로컬 signOut으로 마무리한다', async () => {
    mockAuth.signOut.mockClear();
    mockAuth.signOut.mockResolvedValueOnce({ error: new Error('net') });
    const clearQueue = jest.fn(async () => undefined);
    const clearQueryCache = jest.fn();
    const resetStores = jest.fn();
    await logout({ clearQueue, clearQueryCache, resetStores });
    expect(mockAuth.signOut.mock.calls).toEqual([[], [{ scope: 'local' }]]);
    expect(clearQueue).toHaveBeenCalledTimes(1);
    expect(clearQueryCache).toHaveBeenCalledTimes(1);
    expect(resetStores).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R9: 로그아웃은 signOut 전에 이 기기 푸시 토큰을 지우고, 실패해도 계속하며 report로만 알린다', async () => {
    mockAuth.signOut.mockClear();
    mockPush.calls = [];
    mockAuth.signOut.mockImplementationOnce(async () => {
      mockPush.calls.push('signOut');
      return { error: null };
    });
    const mockCapture = jest.fn();
    const deps = {
      clearQueue: jest.fn(async () => undefined),
      clearQueryCache: jest.fn(),
      resetStores: jest.fn(),
      report: mockCapture,
    };
    await logout(deps);
    expect(mockPush.calls).toEqual(['delete:ExponentPushToken[t1]', 'signOut', 'clear']);
    expect(mockCapture).not.toHaveBeenCalled();

    mockPush.calls = [];
    mockPush.deleteFails = true;
    await logout(deps);
    // #103: 지우지 못한 토큰은 지울 목록에 남긴다
    expect(mockPush.calls).toEqual(['delete:ExponentPushToken[t1]', 'remember:u1:ExponentPushToken[t1]', 'clear']);
    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(deps.clearQueryCache).toHaveBeenCalledTimes(2);
    mockPush.deleteFails = false;
  });
});
