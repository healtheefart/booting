# DB 설계 (부팅)

부팅의 DB는 Supabase(PostgreSQL)다. 이 문서는 **왜 이렇게 설계했는지**를 설명한다.
컬럼·타입·함수 시그니처 전체는 자동 생성 문서 [`docs/generated/db-schema.md`](docs/generated/db-schema.md)를 본다(여기서는 다시 나열하지 않는다).

원본은 모두 `supabase/migrations/`에 있다. 원칙은 [core-beliefs](docs/design-docs/core-beliefs.md) 6·7·8·10·11·12번, 보안 규칙은 [`docs/SECURITY.md`](docs/SECURITY.md)를 따른다.

---

## 1. 한눈에

### 테이블 관계(핵심만)

```mermaid
erDiagram
  profiles ||--o{ group_members : "속한다"
  groups ||--o{ group_members : "멤버"
  groups ||--o{ group_invites : "초대 코드"
  groups ||--o{ messages : "채팅"
  groups ||--o{ challenges : "챌린지"
  challenges ||--o{ challenge_fields : "입력 항목"
  challenges ||--o{ challenge_participants : "참여자"
  profiles ||--o{ challenge_participants : "참여"
  challenges ||--o{ records : "기록"
  profiles ||--o{ records : "찍음"
  records ||--o{ reactions : "반응"
  records ||--o{ comments : "댓글"
  groups ||--o{ care_reminders : "챙겨주기"
  profiles ||--o{ care_reminders : "보호자/받는 사람"
  profiles ||--o{ push_tokens : "기기"
  profiles ||--o{ push_outbox : "보낼 푸시"
```

모든 데이터는 **그룹**에 매달린다. 챌린지·채팅·챙겨주기가 모두 `group_id`(또는 챌린지를 거친 그룹)를 가지므로, "같은 그룹 멤버만" 규칙을 한 함수(`is_group_member`)로 걸 수 있다.

### Storage 버킷

| 버킷 | 공개 | 크기·형식 | 경로 규칙 | 만든 곳 |
|---|---|---|---|---|
| `records` | 비공개 | 6MB, `video/mp4`·`image/jpeg` | `{group_id}/{challenge_id}/{record_id}.mp4·.jpg` | `20261123000005_records.sql` |
| `avatars` | 비공개 | 2MB, `image/jpeg`·`image/png` | `{user_id}/avatar.jpg` | `20261123000002_profiles.sql` |

두 버킷 모두 비공개이고, 앱은 서명 URL로만 읽는다.

---

## 2. 테이블별 역할

| 테이블 | 한 줄 역할 | 핵심 컬럼 |
|---|---|---|
| `profiles` | 사용자 한 명(가입 트리거 `handle_new_user`가 만든다) | `nickname`, `large_text`(큰 글씨 모드), `activity_status` |
| `groups` | 그룹(방). 최대 30명 | `name`, `created_by` |
| `group_members` | 그룹 멤버십. 나간 멤버도 행이 남는다 | `role`, `left_at`(나간 멤버), `chat_muted`(채팅 알림 끄기), `last_read_at` |
| `group_invites` | 초대 코드. 7일 후 만료 | `code`, `expires_at` |
| `group_bans` | 내보낸 사람 목록(다시 못 들어옴) | `group_id`, `user_id` |
| `messages` | 채팅과 활동 소식 | `type`(`text`·`image`·`system`), `ref_type`·`ref_id`, `system_kind` |
| `challenges` | 챌린지. 인증형·예산형·누적형 | `type`, `title`(기본 제목), `record_limit`(기록 제한), `metric_field_id`(집계 대상 항목), `icon`, `ranking_enabled` |
| `challenge_fields` | 만드는 사람이 정한 입력 항목(챌린지당 5개까지) | `key`, `kind`(`number`·`text`·`select`·`boolean`), `required` |
| `challenge_participants` | 챌린지 참여자 | `custom_title`(내 제목) |
| `records` | 기록 한 건 = 2~5초 클립 + 입력값 | `id`(앱이 만든 멱등 키), `captured_at`, `day_key`, `values`, `video_path`(클립), `media_expired_at` |
| `reactions` / `comments` | 기록·메시지·하루 영상에 남기는 반응과 댓글 | `target_type`, `group_id`, `author_deleted`(탈퇴한 사용자) |
| `care_reminders` | 챙겨주기 한 건 | `sender_id`(보호자), `receiver_id`(받는 사람), `repeat_interval_min`, `max_repeats`, `status`(`sending`·`acknowledged`·`missed`·`canceled`) |
| `care_stops` | 그만 받기 | `receiver_id`, `sender_id` |
| `nudges` | 찌르기 기록(1시간 쿨다운 판정용) | `from_user_id`, `to_user_id`, `challenge_id` |
| `push_tokens` | 기기별 푸시 토큰(한 사람 10개까지) | `token`, `platform` |
| `push_outbox` | 보낼 푸시 대기열(서버 전용) | `kind`, `title`, `body`, `data`, `sent_at` |
| `storage_deletions` | Storage 파일 삭제 예약(서버 전용) | `bucket`, `path`, `attempts`, `done_at` |

View 두 개가 있다. `public_profiles`는 같은 그룹 사람의 닉네임·아바타만, `challenge_participants_public`은 내 제목을 뺀 참여자 목록만 보여 준다.

---

## 3. 설계 판단과 이유

### 3-1. DB가 최종 판정한다 (core-beliefs 7)

앱 검증은 편의용이다. 앱을 고쳐 보내도 DB가 막는다. 쓰는 수단은 세 가지다.

- **제약(check)**: 기본 제목 20자, 챌린지 타입 셋 중 하나, 시작일 ≤ 종료일(`20261123000004_challenges.sql`). 챙겨주기 간격 1~60분·횟수 1~10회·자기 자신 금지·메시지 50자(`20261123000201_care_reminders.sql`). 클립 길이 `duration_ms` 2000~5500(`20261123000005_records.sql`).
- **트리거**: `records_before_insert`(`20261123000005_records.sql`)가 기록 한 건마다 순서대로 판정한다.
  1. 촬영 시각이 24시간보다 오래됐거나 5분 넘게 미래면 거부(`record_too_old`, `record_in_future`)
  2. 참여자이면서 지금 그룹 멤버인지(`not_participant`)
  3. 챌린지 기간 안인지(`challenge_not_active`)
  4. 입력값이 입력 항목 정의에 맞는지(`validate_record_values`, `invalid_values`). 예산형 집계 항목은 0 이상
  5. 영상 경로가 이 기록 id의 규칙 경로인지(`invalid_media_path`)
  6. 기록 제한: 하루 N회·N시간 간격(`record_limit_reached`), 시스템 상한 하루 30개(`daily_cap_reached`)

  `challenge_fields_limit` 트리거는 입력 항목을 5개로 묶는다.
- **RPC(security definer)**: 쓰기 대부분은 테이블에 직접 하지 않고 함수로만 한다. 예: `create_challenge`, `accept_invite`(30명 넘으면 `group_full`, `20261123000003_groups.sql`), `send_care`(같은 사람에게 하루 10번, `20261123000207_care_daily_limit.sql`), `send_nudge`(1시간에 1회, `20261123000104_nudges.sql`), `create_invite`(코드와 7일 만료를 DB가 정한다, ADR-0015).

동시에 들어온 기록이 제한을 함께 빠져나가지 않도록, 트리거는 사용자·챌린지 단위 `pg_advisory_xact_lock`으로 줄을 세운다. 챙겨주기의 "보내는 중 1건" 규칙은 부분 unique 인덱스 `care_reminders_one_sending_idx`로도 강제한다.

### 3-2. day_key는 서버가 계산한다 (core-beliefs 12, ADR-0004)

- 하루는 KST 새벽 4시부터 다음 날 새벽 4시까지다. 3:59 기록은 전날이다.
- `day_key_of(ts)`는 `(ts at time zone 'Asia/Seoul') - interval '4 hours'`의 날짜다. 세션 시간대와 상관없다(`20261123000001_day_key.sql`).
- `records_before_insert`가 `captured_at`으로 `day_key`를 다시 계산해 덮어쓴다. **앱이 보낸 day_key는 무시한다.**
- 제한 판정도 도착 시각이 아니라 촬영 시각 기준이다. 3:50에 찍고 4:10에 올라가도 전날 기록으로 센다.
- `app_now()`는 운영에서는 `now()`와 같고, 테스트에서만 `app.now` 설정으로 시각을 고정한다.
- 앱의 `src/lib/day-key`와 DB가 같은 케이스 파일(`supabase/tests/fixtures/day-key-cases.json`)로 테스트한다.

### 3-3. 같은 기록이 두 번 저장되지 않는다 (core-beliefs 11, ADR-0009)

오프라인에서 찍은 기록은 기기 대기열에 남았다가 재시도된다. 그래서 재시도가 두 번 저장되면 안 된다.

- **멱등 키 = 기록 id.** 앱이 촬영할 때 uuid를 만들고, 그 id로 `records`에 `upsert(..., { onConflict: 'id', ignoreDuplicates: true })`를 보낸다(`src/features/records/uploader.ts`). 이미 있으면 조용히 무시된다.
- 트리거는 같은 id가 이미 있으면 검사를 건너뛴다. advisory lock을 기다린 뒤에도 **한 번 더 확인**한다. 그러지 않으면 먼저 저장된 재시도가 제한 개수에 잡혀 영구 실패가 날 수 있다.
- 파일 경로에도 기록 id가 들어간다. 저장 전에는 같은 경로로 다시 올려 덮어쓸 수 있지만(`records_objects_update`), 기록이 저장된 뒤에는 `record_media_saved`가 덮어쓰기를 막는다.
- 활동 소식(system 메시지)은 `records_after_insert`가 만들므로, 기록이 1건이면 메시지도 1건이다.

### 3-4. 서버에서 영상을 처리하지 않는다 (core-beliefs 8, ADR-0003)

- 썸네일은 앱이 만들어 `.jpg`로 올리고, 하루 영상 합치기는 기기 안 네이티브 모듈 `modules/clip-merger`가 한다.
- DB는 경로와 메타데이터만 갖는다. `day_reel` RPC는 그날 클립 목록을 촬영 순서로 돌려줄 뿐이다(`20261123000005_records.sql`).
- `records` 버킷은 6MB, mp4·jpeg만 받는다. 서버에 변환 단계가 없으므로 비용이 거의 들지 않는다.
- 서버 쪽 영상 일은 **지우기**뿐이다. 1년 지난 영상은 `expire_record_media`가 `storage_deletions`에 넣고(기록 행과 입력값은 남김, `20261123000404_media_retention.sql`, ADR-0007), Edge Function `purge-storage`가 파일을 지운다(`20261123000403_storage_purge.sql`).

### 3-5. 폴링하지 않는다 (core-beliefs 10)

| 필요 | 방법 | 근거 |
|---|---|---|
| 채팅 실시간 | `messages`를 `supabase_realtime` publication에 추가. Realtime도 RLS를 따른다 | `20261123000102_chat_write.sql` |
| 푸시 | 모든 푸시는 `push_outbox`에 먼저 쌓인다. 넣는 순간 `push_outbox_after_insert_kick` 트리거가 pg_net으로 Edge Function `send-push`를 깨운다 | `20261123000103_push_outbox.sql`, ADR-0017·0018 |
| 예약 작업 | pg_cron 다섯 개: `send-push-every-minute`(바로 보내기에서 빠진 것 재전송), `care-tick`(다시 알리기·미확인 판정), `notify-media-expiring`, `purge-storage`, `expire-record-media` | `20261123000107_push_schedule.sql`, `20261123000205_care_cron.sql`, `20261123000408_cron_jobs.sql` |

앱은 서버를 주기적으로 묻지 않는다. 주기 작업은 서버 안의 pg_cron만 한다. Edge Function 주소·비밀값은 마이그레이션에 넣지 않고 Vault에서 읽는다.

---

## 4. RLS

### 원칙

- **모든 public 테이블은 RLS를 켜고 정책을 하나 이상 둔다.** 기본은 "같은 그룹의 현재 멤버만"이다(core-beliefs 6).
- 판정 함수 `is_group_member(gid)`는 로그인했고, 그 그룹에 `left_at is null`인 멤버 행이 있을 때만 참이다(`20261123000003_groups.sql`).
- 앱 역할(`anon`, `authenticated`)에는 **읽기 정책만** 주는 것이 기본이다. 쓰기는 RPC로만 한다. 정책이 없는 동작은 모두 거부된다.
- 앱 역할의 `TRUNCATE`·`REFERENCES`·`TRIGGER`·`MAINTAIN` 권한도 회수했다(`20261123000411_revoke_truncate.sql`, `20261123000412_revoke_maintain.sql`).
- `service_role` 키는 Edge Function에서만 쓰고 앱에는 넣지 않는다(core-beliefs 9).

### 테이블별 정책 요약

| 테이블 | 읽기 | 앱이 직접 쓰기 | 나머지 쓰기 |
|---|---|---|---|
| `profiles` | 본인 행만(다른 사람은 `public_profiles` view로 닉네임·아바타만) | 본인 행의 `nickname`·`avatar_url`·`large_text`·`last_seen_at`만 update | 가입 트리거, RPC |
| `groups`, `group_members`, `group_invites`, `messages`, `challenges`, `challenge_fields`, `records`, `reactions` | 같은 그룹 현재 멤버 | `messages`: 본인 이름의 `text`만 insert(컬럼 권한으로 시각·참조 컬럼 막음). `records`: 본인 이름으로 insert(판정은 트리거). `group_invites`: 만든 사람이 delete | RPC |
| `comments` | 같은 그룹 현재 멤버, 지운 댓글 제외 | 없음 | `add_comment`, `delete_comment` |
| `group_bans` | 그룹 방장만 | 없음 | `kick_member`, `unban_member` |
| `challenge_participants` | 본인 행만(내 제목 보호). 다른 참여자는 `challenge_participants_public` | 없음 | `join_challenge`, `set_custom_title` 등 |
| `care_reminders` | 보호자와 받는 사람만 | 없음 | `send_care`, `acknowledge_reminder`, `cancel_care` |
| `care_stops` | 받는 사람만 | 없음 | `stop_care_from`, `resume_care_from` |
| `nudges` | 보낸 사람과 받는 사람만 | 없음 | `send_nudge` |
| `push_tokens` | 본인 토큰만 | 본인 행의 `platform` update, delete | `register_push_token` |
| `push_outbox`, `storage_deletions` | 모두 거부(`deny_all`) | 없음 | 서버 전용(`service_role`, security definer 함수) |

Storage(`storage.objects`)도 같은 원칙이다.

- `records`: 읽기는 첫 폴더(그룹)의 현재 멤버 또는 본인이 올린 파일(`records_objects_select_own`, 나간 그룹의 내 영상용, `20261123000303_records_owner_select.sql`, ADR-0021). 올리기는 본인 소유이고 `{내 그룹}/{그 그룹의 챌린지}/{uuid}` 경로일 때만.
- `avatars`: 올리기·바꾸기는 본인 폴더만, 읽기는 본인과 같은 그룹 사람의 폴더만(`20261123000007_avatars_group_read.sql`).

### 테스트로 확인하는 방법

`npm run test:db`(`jest.db.config.js`)는 Docker 없이 **PGlite**(WASM PostgreSQL)에 `supabase/tests/helpers/stubs.sql`(Supabase가 미리 만드는 `auth`·`storage` 스키마와 역할 흉내)과 마이그레이션 전체를 파일 이름 순으로 적용한다. 그다음 `db.as(uid, ...)`로 특정 사용자(authenticated)인 척 실행해 RLS를 그대로 통과시킨다(`supabase/tests/helpers/db.ts`). 테스트 파일은 `supabase/tests/`에 29개 있다.

| 무엇을 | 테스트 파일 | 예시 테스트 이름 |
|---|---|---|
| RLS 전수 검사 | `supabase/tests/rls-coverage.test.ts` | `RLS: public 스키마 모든 테이블이 RLS on이고 정책 1개 이상` |
| 권한 회수 | 같은 파일 | `SEC: anon·authenticated는 public 테이블에 TRUNCATE·REFERENCES·TRIGGER 권한이 없음` |
| 다른 그룹 차단 | `supabase/tests/records.test.ts` | `REC-R11: 다른 그룹 사용자 records 0행, 같은 그룹 멤버는 보인다` |
| Storage 차단 | 같은 파일 | `REC-R11: 다른 그룹 사용자는 그 그룹 경로의 storage.objects를 읽지도 쓰지도 못한다` |
| 프로필 공개 범위 | `supabase/tests/groups.test.ts` | `AUTH-R10: 같은 그룹 멤버의 public_profiles는 보이고 다른 그룹 사람은 안 보임` |
| day_key | `supabase/tests/records.test.ts` | `REC-R8: 앱이 보낸 day_key는 무시하고 서버가 계산한다` |
| 멱등 저장 | 같은 파일 | `REC-R6: 같은 id 두 번 INSERT(on conflict do nothing) 시 기록 1건·메시지 1건` |
| 기록 제한 | 같은 파일 | `CHL-R5: 제한 none에서도 31번째 daily_cap_reached` |

`rls-coverage.test.ts`는 새 테이블이 생기면 자동으로 검사 대상에 넣으므로, RLS를 빠뜨린 테이블은 품질 게이트(`npm run verify`)에서 막힌다.

---

## 5. 마이그레이션 운영

### 파일 규칙 (`docs/conventions.md` "마이그레이션")

- 이름은 `YYYYMMDDNNNNNN_<주제>.sql`이다. 지금은 모두 `20261123` 날짜에 뒤 번호로 단계를 나눈다: `0000xx` M1(핵심 루프), `0001xx` M2(함께하기·푸시), `0002xx` M3(챙겨주기), `0003xx` M4(내 기록·반응), `0004xx` M5(관리·보관·출시 준비).
- **한 번 적용한 파일은 고치지 않는다.** 바꿀 것은 새 파일로 더한다(예: `20261123000110_messages_blank_body_escape.sql`이 `...109`를 보완).
- 테이블을 만들면 **같은 파일 안에서** RLS를 켜고 정책을 만든다.
- public 테이블은 마이그레이션으로만 만든다. 대시보드에서 만들지 않는다(`docs/SECURITY.md`).
- 확장 의존 코드(pg_cron, pg_net, Realtime publication)는 "있을 때만" 실행되게 감싸서, 로컬 PGlite와 호스팅 양쪽에 같은 파일을 적용한다.
- 현재 마이그레이션은 **38개**다.

### 호스팅 반영 순서 ([`docs/generated/README.md`](docs/generated/README.md))

1. PR에서 `npm run test:db`와 `npm run verify`를 통과시킨다.
2. 사람이(계정 필요) `npx supabase migration list`로 차이를 보고 `npx supabase db push`로 호스팅 DB에 적용한다. 앞 번호 파일이 늦게 들어온 경우는 `--include-all`을 쓴다.
3. `npx supabase gen types typescript ... --schema public > src/lib/database.types.ts`로 앱 타입을 다시 만들고 Prettier로 맞춘다. 키 순서가 어긋나면 `scripts/db-generated-sync.test.ts`가 실패한다.
4. `npm run gen:db-schema`로 `docs/generated/db-schema.md`를 다시 만든다(PGlite에 적용해 카탈로그에서 읽음).
5. pg_cron을 나중에 켰다면 `select public.register_cron_jobs();`를 다시 실행한다. 같은 이름이면 바꿔 써서 작업이 늘지 않는다.

---

## 6. 맞바꾼 것과 한계

- **쓰기를 RPC로 모았다.** 규칙이 한곳에 모이고 앱 우회가 불가능하지만, security definer 함수가 많아져 함수마다 `search_path = ''`, `revoke ... from public, anon`, 권한 검사를 빠짐없이 해야 한다.
- **PGlite 테스트는 진짜가 아니다.** 진짜 동시성은 재현하지 못해 advisory lock은 함수 정의의 순서만 확인한다. pg_cron·pg_net·Realtime·Vault는 테스트 DB에 없어 건너뛴다. 호스팅에서만 확인된다.
- **호스팅 DB만의 권한은 테스트가 못 본다.** `supabase_admin` 소유 기본 권한에는 앱 역할의 TRUNCATE 등이 남아 있고, 마이그레이션의 `postgres` 역할로는 바꿀 수 없다. 그래서 대시보드에서 표를 만들지 않는다는 규칙으로 막는다(`docs/SECURITY.md`).
- **나간 멤버와 탈퇴한 사용자.** 기록과 메시지를 남기기 위해 `group_members` 행을 지우지 않고 `left_at`을 쓴다. 읽기 정책은 "현재 멤버"만 보므로, 나간 사람은 그룹 데이터를 더 못 보지만 자기 영상은 본인 소유 정책으로 계속 읽는다.
- **영상은 1년 뒤 지운다.** 비용을 0에 가깝게 두려는 선택이다. 기록 행·입력값·진행률은 남고 하루 영상에서 그 클립만 "만료"로 표시된다(ADR-0007).
- **촬영 시각은 기기 시계를 믿는다.** 서버는 24시간 전~5분 뒤 범위만 허용해 조작 폭을 줄인다. 그 안에서는 기기 시각이 day_key를 정한다.
- **푸시 재전송은 매분 주기다.** 바로 보내기에서 빠지거나 되돌린 행은 `send-push-every-minute`가 다시 보내므로, 그런 푸시는 1분쯤 늦을 수 있다.
