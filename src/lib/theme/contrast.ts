// WCAG 2.x 대비(상대 휘도). 색 토큰의 글자·배경 조합이 4.5:1을 넘는지 테스트로 지킨다(QUALITY).

function parseHex(color: string): [number, number, number] {
  const digits = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
  if (!digits) throw new Error(`hex 색이 아님: ${color}`);
  const hex = digits.length === 3 ? [...digits].map((c) => c + c).join('') : digits;
  const byte = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return [byte(0), byte(2), byte(4)];
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(color: string): number {
  const [r, g, b] = parseHex(color);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** 두 색의 대비 비율(1~21). `#rgb`·`#rrggbb`만 받는다. */
export function contrastRatio(fg: string, bg: string): number {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
