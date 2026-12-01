# ADR-0028: 신고 기록은 그룹이 지워져도 1년 보관하고 대상 작성자를 함께 남긴다

- 상태: 확정 · 날짜: 2026-12-01 · 관련: [08-social 요구사항](../../specs/08-social/requirements.md) SOC-R13, R14, [ADR-0013](ADR-0013-block-and-report-filtering.md), [ADR-0007](ADR-0007-data-retention.md), M5 Task 6

## 맥락
신고(`reports`)는 운영자가 24시간 안에 확인하고 삭제·이용 제한을 하는 근거다(SOC-R14). 처음 구현은 `group_id`를 `on delete cascade`로 두어 그룹이 지워지면 그 그룹 콘텐츠의 신고도 함께 지워졌다. 그러면 신고당한 사람이 그룹을 지우는 것만으로 신고 이력이 사라지고, 같은 사람이 여러 그룹에서 반복해서 신고당해도 추적할 수 없다. 반대로 신고 기록을 끝없이 두면 개인정보를 필요 이상 오래 보관한다.

## 결정
1. **그룹을 지워도 신고 기록은 남긴다.** `reports.group_id`는 `on delete set null`이다.
2. **대상 작성자를 남긴다.** `reports.target_author_id`(→ `profiles`, `on delete set null`)를 `report_content`가 대상에서 찾아 채운다(기록 `records.user_id`, 댓글 `comments.user_id`, 메시지 `messages.sender_id`, 사용자 신고는 대상 id). 그룹이 지워지고 콘텐츠가 사라져도 반복 신고 대상자를 찾을 수 있다. 작성자가 탈퇴하면 비운다(SOC-R13). 신고한 사람이 탈퇴하면 그 사람의 신고는 지운다(기존 `reporter_id on delete cascade`, `delete_account_data`).
3. **보관 기간 1년.** `purge_old_reports()`(security definer, service_role 전용)가 `app_now()` 기준 신고한 지 1년이 지난 행을 지운다. `register_cron_jobs()`를 0408의 다섯 작업 그대로 두고 `purge-old-reports`(매일 20:00 UTC = 05:00 KST)를 더해 다시 만든다(마이그레이션 0414). pg_cron이 없으면(PGlite·로컬) 등록하지 않는다.
4. **개인정보처리방침**에 "신고 기록은 신고한 날로부터 1년 동안 보관하고 그 뒤에 지워요"를 적는다(`web/privacy/index.html` 4장).

## 이유
- 운영 처리(24시간)와 반복 신고 판단에는 그룹과 상관없이 이력이 필요하다.
- 1년은 영상 보관 기간(ADR-0007)과 같아 사용자에게 설명하기 쉽다.
- 작성자 id만 남기고 닉네임·내용 사본은 따로 두지 않는다(콘텐츠가 지워지면 detail과 사유만 남는다).

## 대안
- 그룹과 함께 지우기(`on delete cascade`): 신고 이력이 쉽게 사라진다. 버림.
- 기간 없이 보관: 필요 이상 오래 보관한다. 버림.

## 결과
- 그룹이 지워진 뒤의 신고는 `group_id`가 비어 있고 `target_id`가 가리키던 콘텐츠도 없을 수 있다. 운영자는 `target_author_id`·사유·detail로 판단한다.
- `hidden_contents`는 그룹 삭제와 상관없이 남는다(대상이 없으면 아무것도 숨기지 않는다).
- 신고한 사람에게 계속 숨기는 판정은 `reports`가 아니라 `report_hides`(신고한 사람·대상 종류·대상 id만, 사유·내용 없음)로 한다. `reports`만 1년 뒤 지우고 `report_hides`는 남겨 1년이 지나도 숨김이 유지된다(SOC-R5). 신고한 사람이 탈퇴하면 `report_hides`도 지운다(`on delete cascade`, 2026-12-01 결정).
