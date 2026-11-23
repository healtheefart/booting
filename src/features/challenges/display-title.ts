// 제목 표시(CHL-R13): 내 화면은 `custom_title ?? title`, 그룹·타인 화면과 활동 소식은 `title`.
// 그룹·타인 화면에서는 `me`를 넘기지 않는다.
export function displayTitle(c: { title: string }, me?: { custom_title: string | null } | null): string {
  return me?.custom_title ?? c.title;
}
