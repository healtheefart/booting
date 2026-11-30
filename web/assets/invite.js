// 초대 웹 페이지 로직(GRP-R19). 브라우저와 Jest(require) 양쪽에서 쓴다. 외부 스크립트 없음.
// 주소 경로에서 초대 코드를 읽어 앱 열기·스토어 버튼을 채운다.
// 화면에는 textContent·href·hidden만 쓴다(HTML 문자열을 끼워 넣는 방식은 쓰지 않는다).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BootingInvite = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // 스토어 주소. 출시 전에는 자리표시자다. iOS는 앱 등록 뒤 앱 ID(id숫자)로 바꾼다.
  const ANDROID_PACKAGE = 'app.booting';
  const IOS_APP_ID = 'PLACEHOLDER_IOS_APP_ID';
  const STORES = {
    ios: 'https://apps.apple.com/kr/app/id' + IOS_APP_ID,
    android: 'https://play.google.com/store/apps/details?id=' + ANDROID_PACKAGE,
  };

  // 영숫자 12자가 아니면 버린다(앱의 isInviteCode와 같은 규칙).
  function parseCode(pathname) {
    const m = /^\/invite\/([0-9A-Za-z]{12})\/?$/.exec(String(pathname || ''));
    return m ? m[1] : null;
  }

  function render(doc, pathname, userAgent, stores) {
    const open = doc.getElementById('open-app');
    const store = doc.getElementById('store');
    const message = doc.getElementById('message');
    const code = parseCode(pathname);
    if (code === null) {
      message.textContent = '초대 링크가 올바르지 않아요. 보낸 사람에게 링크를 다시 받아 주세요.';
      message.hidden = false;
      return;
    }
    open.href = 'booting://invite/' + code;
    open.hidden = false;
    const isAndroid = /Android/i.test(userAgent || '');
    store.href = isAndroid ? stores.android : stores.ios;
    store.textContent = isAndroid ? 'Google Play에서 받기' : 'App Store에서 받기';
    store.hidden = false;
  }

  if (typeof document !== 'undefined' && typeof location !== 'undefined') {
    render(document, location.pathname, navigator.userAgent, STORES);
  }

  return { parseCode: parseCode, render: render };
});
