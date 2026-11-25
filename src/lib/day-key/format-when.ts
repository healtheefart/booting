// 시각 안내 표기(KST). 촬영 모달·챌린지 상세·챌린지 탭 카드가 같은 표기를 쓴다(REC-R7, CTAB-R4, #59).
// 날짜 구분은 day_key가 아니라 KST 달력 날짜다(새벽 1시에 본 04:00은 '오늘').

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const kstParts = (d: Date) => {
  const k = new Date(d.getTime() + KST_OFFSET_MS);
  return {
    y: k.getUTCFullYear(),
    m: k.getUTCMonth() + 1,
    d: k.getUTCDate(),
    h: k.getUTCHours(),
    min: k.getUTCMinutes(),
  };
};

const kstDayNumber = (date: Date) => Math.floor((date.getTime() + KST_OFFSET_MS) / DAY_MS);

/** "오늘 오후 3시 20분", "내일 오전 4시", "11월 28일 오전 9시 30분" */
export function formatWhen(until: Date, now: Date): string {
  const p = kstParts(until);
  const diff = kstDayNumber(until) - kstDayNumber(now);
  const day = diff <= 0 ? '오늘' : diff === 1 ? '내일' : `${p.m}월 ${p.d}일`;
  const meridiem = p.h < 12 ? '오전' : '오후';
  const hour12 = p.h % 12 === 0 ? 12 : p.h % 12;
  const minute = p.min === 0 ? '' : ` ${p.min}분`;
  return `${day} ${meridiem} ${hour12}시${minute}`;
}
