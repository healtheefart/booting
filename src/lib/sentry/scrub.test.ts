import { REDACTED, scrubBreadcrumb, scrubEvent, scrubString } from './scrub';

const SIGNED =
  'https://abc.supabase.co/storage/v1/object/sign/videos/g1/u1/r1.mp4?token=eyJhbGciOi.payload.sig&t=2026-11-23';

describe('scrubEvent', () => {
  it('QUALITY: 서명 URL 쿼리 제거', () => {
    const event = {
      request: { url: SIGNED, query_string: 'token=eyJhbGciOi.payload.sig' },
      message: `불러오기 실패: ${SIGNED} (재시도)`,
      breadcrumbs: [{ category: 'fetch', data: { url: SIGNED, method: 'GET', status_code: 403 } }],
    };

    const out = scrubEvent(event);

    expect(out.request).toEqual({ url: 'https://abc.supabase.co/storage/v1/object/sign/[제거]' });
    // 영상 경로(g1/u1/r1.mp4)도 남기지 않는다(conventions.md)
    expect(JSON.stringify(out)).not.toContain('r1.mp4');
    expect(out.message).toBe('불러오기 실패: https://abc.supabase.co/storage/v1/object/sign/[제거] (재시도)');
    expect(out.breadcrumbs[0]).toEqual({
      category: 'fetch',
      data: {
        url: 'https://abc.supabase.co/storage/v1/object/sign/[제거]',
        method: 'GET',
        status_code: 403,
      },
    });
    expect(JSON.stringify(out)).not.toContain('token');
    // 원본은 바꾸지 않는다
    expect(event.request.url).toBe(SIGNED);
  });

  it('QUALITY: 메시지 문자열 속 ExponentPushToken 제거', () => {
    const out = scrubEvent({
      message: '등록 실패 ExponentPushToken[xxxxAAAA-bbbb] 와 ExpoPushToken[yyy]',
      extra: { note: 'Authorization: Bearer eyJhbGciOi.payload.sig', who: 'mom@example.com 에게 보냄' },
      exception: {
        values: [{ type: 'Error', value: 'token ExponentPushToken[zz] 거부' }],
      },
    });

    expect(out.message).toBe('등록 실패 [제거] 와 [제거]');
    expect(out.extra).toEqual({ note: 'Authorization: [제거]', who: '[제거] 에게 보냄' });
    // Sentry 자체 필드(exception.values)는 지우지 않고 문자열만 고친다
    expect(out.exception).toEqual({ values: [{ type: 'Error', value: 'token [제거] 거부' }] });
  });

  it('QUALITY: breadcrumb의 values·body 키 제거', () => {
    const out = scrubEvent({
      breadcrumbs: [
        {
          category: 'xhr',
          data: {
            url: 'https://abc.supabase.co/rest/v1/records',
            method: 'POST',
            body: '{"values":{"amount":12000}}',
            values: { amount: 12000 },
            video_path: 'g1/u1/r1.mp4',
          },
        },
        { category: 'navigation', message: '화면 이동' },
      ],
    });

    expect(out.breadcrumbs).toEqual([
      { category: 'xhr', data: { url: 'https://abc.supabase.co/rest/v1/records', method: 'POST' } },
      { category: 'navigation', message: '화면 이동' },
    ]);
    expect(scrubBreadcrumb({ data: { values: [1], ok: true } })).toEqual({ data: { ok: true } });
  });

  it('QUALITY: user.email 제거하고 id 유지', () => {
    const out = scrubEvent({
      user: { id: 'u-1', email: 'mom@example.com', username: '엄마', ip_address: '1.2.3.4' },
    });
    expect(out.user).toEqual({ id: 'u-1' });

    expect(scrubEvent({ user: { email: 'mom@example.com' } }).user).toEqual({});
    expect(scrubEvent({ message: 'x' })).toEqual({ message: 'x' });
  });
});

describe('scrubEvent 강화', () => {
  it('SEC: 이벤트 전체에서 차단 목록 키의 값을 [제거]로 바꾼다(대소문자 무시)', () => {
    const out = scrubEvent({
      extra: {
        access_token: 'a',
        Refresh_Token: 'b',
        nested: { TOKEN: 'c', apiKey: 'd', code_verifier: 'e', Password: 'f', list: [{ email: 'g' }] },
        values: { amount: 12000 },
        ok: 'fine',
      },
      contexts: { upload: { video_path: 'g1/u1/r1.mp4', thumb_path: 'g1/u1/r1.jpg', state: 'failed' } },
      request: {
        url: 'https://abc.supabase.co/rest/v1/x',
        headers: { Authorization: 'x', apikey: 'k', Accept: '*/*' },
      },
      tags: { body: '밥 먹었어?', screen: 'chat' },
      breadcrumbs: [{ category: 'ui', message: '탭', data: { thumb_path: 'g1/u1/r1.jpg', Authorization: 'x', n: 1 } }],
    });

    expect(out.extra).toEqual({
      access_token: REDACTED,
      Refresh_Token: REDACTED,
      nested: {
        TOKEN: REDACTED,
        apiKey: REDACTED,
        code_verifier: REDACTED,
        Password: REDACTED,
        list: [{ email: REDACTED }],
      },
      values: REDACTED,
      ok: 'fine',
    });
    expect(out.contexts).toEqual({ upload: { video_path: REDACTED, thumb_path: REDACTED, state: 'failed' } });
    expect(out.request).toEqual({
      url: 'https://abc.supabase.co/rest/v1/x',
      headers: { Authorization: REDACTED, apikey: REDACTED, Accept: '*/*' },
    });
    expect(out.tags).toEqual({ body: REDACTED, screen: 'chat' });
    // breadcrumb data의 차단 키는 지운다(기존 규칙)
    expect(out.breadcrumbs).toEqual([{ category: 'ui', message: '탭', data: { n: 1 } }]);
  });

  it('SEC: exception.values는 Sentry 자체 필드라 남기고, 그 안의 문자열과 키는 계속 정리한다', () => {
    const out = scrubEvent({
      exception: {
        values: [
          {
            type: 'Error',
            value: 'jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc-DEF_123 거부',
            stacktrace: { frames: [{ function: 'f', vars: { token: 'secret' } }] },
          },
        ],
      },
      threads: { values: [{ id: 1, name: 'main' }] },
    });
    expect(out.exception).toEqual({
      values: [
        {
          type: 'Error',
          value: `jwt ${REDACTED} 거부`,
          stacktrace: { frames: [{ function: 'f', vars: { token: REDACTED } }] },
        },
      ],
    });
    expect(out.threads).toEqual({ values: [{ id: 1, name: 'main' }] });
    // 다른 곳의 values 키는 지운다
    expect(scrubEvent({ extra: { exception: { values: [1] } } }).extra).toEqual({ exception: { values: REDACTED } });
  });

  it('SEC: 문자열 속 JWT를 지운다', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1LTEiLCJyb2xlIjoiYXV0aGVudGljYXRlZCJ9.s1g-n_ATURE';
    expect(scrubString(`세션 ${jwt} 만료`)).toBe(`세션 ${REDACTED} 만료`);
    expect(scrubEvent({ message: `refresh 실패 access=${jwt}` }).message).toBe(`refresh 실패 access=${REDACTED}`);
  });

  it('SEC: Storage URL의 객체 경로(영상 경로)를 지운다', () => {
    const base = 'https://abc.supabase.co/storage/v1/object';
    expect(scrubString(`${base}/sign/videos/g1/u1/r1.mp4?token=x`)).toBe(`${base}/sign/${REDACTED}`);
    expect(scrubString(`실패 ${base}/public/avatars/u1/avatar.jpg (404)`)).toBe(
      `실패 ${base}/public/${REDACTED} (404)`,
    );
    expect(scrubString(`${base}/authenticated/thumbs/g1/u1/r1.jpg#x`)).toBe(`${base}/authenticated/${REDACTED}#x`);
    expect(scrubString(`${base}/list/videos`)).toBe(`${base}/list/videos`);
  });

  it('SEC: 초대 링크의 코드를 지운다', () => {
    expect(scrubString('열기 booting://invite/Ab3dEf9h 실패')).toBe(`열기 booting://invite/${REDACTED} 실패`);
    expect(scrubString('https://booting.app/invite/Ab3dEf9h?src=kakao')).toBe(`https://booting.app/invite/${REDACTED}`);
    expect(scrubString('https://booting.app/invite/Ab3dEf9h/')).toBe(`https://booting.app/invite/${REDACTED}/`);
    expect(scrubString('booting://challenge/123')).toBe('booting://challenge/123');
  });

  it('SEC: transaction 이벤트(beforeSendTransaction)의 spans description·data도 같은 규칙으로 정리한다', () => {
    const signed = 'https://abc.supabase.co/storage/v1/object/sign/videos/g1/u1/r1.mp4?token=eyJa.b.c';
    const tx = {
      type: 'transaction',
      transaction: '/(tabs)/challenges',
      spans: [
        {
          op: 'http.client',
          description: `GET ${signed}`,
          data: { url: signed, 'http.query': 'token=x', authorization: 'Bearer abc', body: '{"values":1}' },
        },
        { op: 'navigation', description: '초대 booting://invite/Ab3dEf9h', data: { email: 'mom@example.com' } },
      ],
    };
    const out = scrubEvent(tx);
    expect(out.spans).toEqual([
      {
        op: 'http.client',
        description: `GET https://abc.supabase.co/storage/v1/object/sign/${REDACTED}`,
        data: {
          url: `https://abc.supabase.co/storage/v1/object/sign/${REDACTED}`,
          'http.query': REDACTED,
          authorization: REDACTED,
          body: REDACTED,
        },
      },
      { op: 'navigation', description: `초대 booting://invite/${REDACTED}`, data: { email: REDACTED } },
    ]);
    expect(out.transaction).toBe('/(tabs)/challenges');
    expect(JSON.stringify(out)).not.toMatch(/g1\/u1|Ab3dEf9h|mom@/);
  });
});
