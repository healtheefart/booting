import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 그룹 관리·신고·차단·채팅 사진 화면을 다시 짜도 지켜야 할 것(M6-T9 보안 확인). 화면 파일은 렌더러 없이 소스로 본다.
// 되돌리기 어려운 동작(그룹 삭제 GRP-R14, 내보내기 GRP-R12, 방장 넘기기 GRP-R13, 나가기 GRP-R10, 차단 SOC-R6)은
// [취소] 버튼이 있는 확인 Alert를 거쳐서만 서버 함수를 부른다. 그룹 삭제는 두 번 확인한다.

const ROOT = join(__dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
const count = (source: string, re: RegExp) => source.match(new RegExp(re.source, 'g'))?.length ?? 0;

/**
 * `call`(예: `del.mutateAsync(`)이 파일에 한 번만 있고, 그 앞 `from`(확인 함수 시작)부터의 구간에
 * [취소]가 있는 `Alert.alert(`가 `alerts`개 열려 있는지(버튼 배열이 닫히지 않은 채) 본다.
 */
function confirmedBefore(source: string, from: string, call: string, alerts: number): boolean {
  if (source.split(call).length !== 2) return false;
  const start = source.indexOf(from);
  const at = source.indexOf(call);
  if (start === -1 || start > at) return false;
  const span = source.slice(start, at);
  return (
    count(span, /Alert\.alert\(/) === alerts &&
    count(span, /style: 'cancel'/) === alerts &&
    // 마지막 Alert의 버튼 배열이 닫히기 전에 불러야 한다
    !/\]\s*\)/.test(span.slice(span.lastIndexOf('Alert.alert(')))
  );
}

const GROUP_INFO = 'app/(modals)/group-info/[id].tsx';
const ACTIONS_SHEET = 'src/features/social/ContentActionsSheet.tsx';

describe('그룹 관리·차단 안전 검사', () => {
  test('보안: 그룹 삭제·내보내기·방장 넘기기·나가기·차단은 확인 Alert를 거쳐서만 서버 함수를 부름', () => {
    // 검사 자체가 확인 없는 호출을 잡는지 먼저 본다
    const ok = [
      'const confirmDelete = () =>',
      "  Alert.alert(a, undefined, [{ text: c, style: 'cancel' }, { text: d, onPress: () =>",
      "    Alert.alert(b, undefined, [{ text: c, style: 'cancel' }, { text: d, onPress: () => void del.mutateAsync(id) }]) }]);",
    ].join('\n');
    expect(confirmedBefore(ok, 'const confirmDelete', 'del.mutateAsync(', 2)).toBe(true);
    // 한 번만 확인, 확인 없이 바로, 취소 없는 안내 팝업, Alert가 닫힌 뒤 호출, 두 군데서 호출
    expect(confirmedBefore(ok, 'const confirmDelete', 'del.mutateAsync(', 1)).toBe(false);
    expect(
      confirmedBefore('const confirmDelete = () => del.mutateAsync(id);', 'const confirmDelete', 'del.mutateAsync(', 2),
    ).toBe(false);
    expect(
      confirmedBefore(
        ok.replaceAll("style: 'cancel'", "style: 'default'"),
        'const confirmDelete',
        'del.mutateAsync(',
        2,
      ),
    ).toBe(false);
    expect(
      confirmedBefore(
        "const go = () => Alert.alert(a, b, [{ text: c, style: 'cancel' }]); del.mutateAsync(id);",
        'const go',
        'del.mutateAsync(',
        1,
      ),
    ).toBe(false);
    expect(
      confirmedBefore(
        `${ok}\n<AppButton onPress={() => del.mutateAsync(id)} />`,
        'const confirmDelete',
        'del.mutateAsync(',
        2,
      ),
    ).toBe(false);

    const info = read(GROUP_INFO);
    // 그룹 삭제는 두 번, 내보내기·방장 넘기기는 한 번 확인한다(멤버 메뉴 Alert 다음 확인 Alert)
    expect(confirmedBefore(info, 'const confirmDelete', 'del.mutateAsync(', 2)).toBe(true);
    expect(confirmedBefore(info, 'Alert.alert(s.kickConfirmTitle', 'kick.mutateAsync(', 1)).toBe(true);
    expect(confirmedBefore(info, 'Alert.alert(s.transferConfirmTitle', 'transfer.mutateAsync(', 1)).toBe(true);
    // 나가기: 서버 함수는 doLeave 안에서만, doLeave는 [취소]가 있는 확인 Alert에서만 부른다
    expect(info.split('leave.mutateAsync(').length).toBe(2);
    expect(confirmedBefore(info, 'const confirmLeave', 'void doLeave()', 1)).toBe(true);
    expect(count(info, /\bdoLeave\b/)).toBe(2);
    // 버튼은 확인 함수에 이어져 있다
    expect(info).toMatch(/onPress=\{confirmDelete\}/);
    expect(info).toMatch(/onPress=\{confirmLeave\}/);
    expect(info).toMatch(/onPress=\{manageable \? \(\) => openMemberMenu\(m\.user_id, name\) : undefined\}/);

    // 차단: 서버 함수는 doBlock 안에서만, doBlock은 [취소]가 있는 확인 Alert에서만 부른다
    const sheet = read(ACTIONS_SHEET);
    expect(sheet.split('block.mutateAsync(').length).toBe(2);
    expect(confirmedBefore(sheet, 'const confirmBlock', 'void doBlock(id)', 1)).toBe(true);
    expect(count(sheet, /\bdoBlock\b/)).toBe(2);
    expect(sheet).toMatch(/onPress=\{\(\) => confirmBlock\(userId\)\}/);
  });

  test('보안: 채팅 사진·신고·차단 화면은 서명 URL·오류 원문을 로그나 화면에 남기지 않음', () => {
    for (const path of [
      'src/features/chat/ImageMessage.tsx',
      ACTIONS_SHEET,
      'src/features/social/report/ReportSheet.tsx',
      'src/features/social/block/BlockedMessageRow.tsx',
      'app/(modals)/settings/blocked.tsx',
      'app/(modals)/group-bans/[id].tsx',
      'app/challenge/[id]/ranking.tsx',
    ]) {
      const source = read(path);
      // 로그를 남기지 않고, 오류 원문(e.message)을 화면 문장으로 쓰지 않는다
      expect([path, count(source, /\bconsole\.|\bSentry\b/)]).toEqual([path, 0]);
      expect([path, count(source, /\b(e|err|error)\.message\b/)]).toEqual([path, 0]);
    }
    // 그룹 정보는 카카오 공유 실패에서 오류 종류만 남긴다(링크·그룹 이름 없이)
    const info = read(GROUP_INFO);
    expect(info.match(/console\.\w+\([^)]*\)/g)).toEqual([
      "console.warn('kakao share failed', e instanceof Error ? e.name : typeof e)",
    ]);
    expect(count(info, /\bSentry\b/)).toBe(0);
    expect(count(info, /\b(e|err|error)\.message\b/)).toBe(0);
  });
});
