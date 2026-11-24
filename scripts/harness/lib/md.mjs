// 마크다운 파서(Node 내장만). 모든 함수는 \r\n을 받는다.
const lines = (text) => text.split(/\r?\n/);
const FENCE = /^\s*(```|~~~)/;

/** 펜스 안 줄(펜스 줄 포함)을 빈 줄로 바꾼다. 줄 번호는 유지된다. */
export function stripFences(text) {
  let fence = null;
  return lines(text)
    .map((l) => {
      const m = FENCE.exec(l);
      if (fence) {
        if (m && m[1] === fence) fence = null;
        return '';
      }
      if (m) {
        fence = m[1];
        return '';
      }
      return l;
    })
    .join('\n');
}

/** `## <heading>` 다음 줄부터 다음 `## ` 전까지. 펜스 안 제목은 무시. 없으면 null. */
export function section(text, heading) {
  const orig = lines(text);
  const clean = lines(stripFences(text));
  const start = clean.findIndex((l) => /^##[ \t]/.test(l) && l.replace(/^##[ \t]+/, '').trim() === heading);
  if (start < 0) return null;
  let end = orig.length;
  for (let i = start + 1; i < clean.length; i++) {
    if (/^##[ \t]/.test(clean[i])) {
      end = i;
      break;
    }
  }
  return orig
    .slice(start + 1, end)
    .join('\n')
    .trim();
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (s[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
}

/** 첫 GFM 표. 셀은 plain() 전 원문(앞뒤 공백 제거, `\|` -> `|`). */
export function table(text) {
  const ls = lines(stripFences(text));
  for (let i = 0; i + 1 < ls.length; i++) {
    if (
      ls[i].includes('|') &&
      /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(ls[i + 1]) &&
      ls[i + 1].includes('-')
    ) {
      const header = splitRow(ls[i]);
      const rows = [];
      for (let j = i + 2; j < ls.length && ls[j].trim().startsWith('|'); j++) rows.push(splitRow(ls[j]));
      return { header, rows };
    }
  }
  return { header: [], rows: [] };
}

/** `*`, `` ` ``, `_` 제거, 공백 정리. */
export function plain(cell) {
  return cell.replace(/[*`_]/g, '').replace(/\s+/g, ' ').trim();
}

/** 펜스 밖 `- [ ]` / `- [x]`(대소문자 무시). line은 1부터. */
export function checkboxes(text) {
  const out = [];
  lines(stripFences(text)).forEach((l, i) => {
    const m = /^\s*[-*]\s+\[([ xX])\]\s*(.*)$/.exec(l);
    if (m) out.push({ line: i + 1, checked: m[1] !== ' ', text: m[2].trim() });
  });
  return out;
}
