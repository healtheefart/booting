<!-- 자동 생성 파일이다. 손으로 고치지 말고 `npm run gen:db-schema`로 다시 만든다. -->
# DB 스키마 (public)

> 자동 생성 문서. 원본은 `supabase/migrations/`이고, PGlite에 마이그레이션을 적용한 뒤 시스템 카탈로그에서 읽었다.
> 마이그레이션을 바꾸면 `npm run gen:db-schema`로 다시 만든다.

적용한 마이그레이션:
- `20261123000001_day_key.sql`
- `20261123000002_profiles.sql`
- `20261123000003_groups.sql`
- `20261123000004_challenges.sql`
- `20261123000005_records.sql`
- `20261123000006_challenge_tab.sql`
- `20261123000007_avatars_group_read.sql`
- `20261123000008_leave_challenge_ended.sql`
- `20261123000009_challenge_cards_unit.sql`
- `20261123000101_push_tokens.sql`
- `20261123000102_chat_write.sql`
- `20261123000103_push_outbox.sql`
- `20261123000104_nudges.sql`
- `20261123000105_media_expiring.sql`
- `20261123000106_rls_deny_policies.sql`
- `20261123000107_push_schedule.sql`
- `20261123000108_activity_push_data.sql`
- `20261123000109_messages_blank_body.sql`
- `20261123000110_messages_blank_body_escape.sql`
- `20261123000111_forget_push_token.sql`
- `20261123000201_care_reminders.sql`
- `20261123000202_care_lifecycle.sql`
- `20261123000203_care_dispatch.sql`
- `20261123000204_care_membership.sql`
- `20261123000205_care_cron.sql`
- `20261123000206_care_resend_interval.sql`
- `20261123000207_care_daily_limit.sql`
- `20261123000301_my_records.sql`
- `20261123000302_reactions_comments.sql`
- `20261123000303_records_owner_select.sql`
- `20261123000401_group_admin.sql`
- `20261123000402_challenge_record_manage.sql`
- `20261123000403_storage_purge.sql`
- `20261123000404_media_retention.sql`
- `20261123000408_cron_jobs.sql`
- `20261123000410_ranking.sql`
- `20261123000411_revoke_truncate.sql`
- `20261123000412_revoke_maintain.sql`
- `20261123000413_blocks.sql`
- `20261123000414_reports.sql`
- `20261123000415_account_deletion.sql`
- `20261123000416_chat_images.sql`
- `20261123000417_ranking_block_filter.sql`
- `20261123000418_push_retry.sql`
- `20261123000419_hidden_record_activity.sql`
- `20261123000602_record_memo.sql`
- `20261123000701_record_duration_3s.sql`
- `20261123000702_member_day_clips.sql`
- `20261123000703_drop_comments.sql`
- `20261123000704_message_replies.sql`
- `20261123000801_remove_care_nudge.sql`
- `20261123000802_notify_settings.sql`
- `20261123000803_direct_rooms.sql`
- `20261123000804_challenge_alarms.sql`
- `20261123000805_notes.sql`
- `20261123000806_challenge_participation_limit.sql`
- `20261123000807_direct_room_names.sql`
- `20261123000808_orphan_record_media.sql`
- `20261123000809_purge_recheck_referenced.sql`
- `20261123000901_activity_mute.sql`

## 테이블

### `blocks`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `blocker_id` | `uuid` | not null |  |
| `blocked_id` | `uuid` | not null |  |
| `created_at` | `timestamp with time zone` | not null | `app_now()` |

정책:
- `blocks_delete` (DELETE)
- `blocks_select` (SELECT)

### `challenge_alarm_runs`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null | `gen_random_uuid()` |
| `alarm_id` | `uuid` | not null |  |
| `user_id` | `uuid` | not null |  |
| `day_key` | `date` | not null |  |
| `sent_count` | `integer` | not null |  |
| `next_at` | `timestamp with time zone` | null |  |
| `stopped` | `text` | null |  |
| `created_at` | `timestamp with time zone` | not null | `now()` |

정책:
- `challenge_alarm_runs_select` (SELECT)

### `challenge_alarms`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null | `gen_random_uuid()` |
| `challenge_id` | `uuid` | not null |  |
| `weekdays` | `smallint[]` | not null |  |
| `at_time` | `time without time zone` | not null |  |
| `created_at` | `timestamp with time zone` | not null | `app_now()` |

정책:
- `challenge_alarms_select` (SELECT)

### `challenge_fields`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null | `gen_random_uuid()` |
| `challenge_id` | `uuid` | not null |  |
| `key` | `text` | not null |  |
| `label` | `text` | not null |  |
| `kind` | `text` | not null |  |
| `unit` | `text` | null |  |
| `options` | `jsonb` | null |  |
| `required` | `boolean` | not null | `false` |
| `sort_order` | `integer` | not null | `0` |

정책:
- `challenge_fields_select` (SELECT)

### `challenge_participants`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `challenge_id` | `uuid` | not null |  |
| `user_id` | `uuid` | not null |  |
| `joined_at` | `timestamp with time zone` | not null | `now()` |
| `custom_title` | `text` | null |  |

정책:
- `challenge_participants_select` (SELECT)

### `challenges`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null | `gen_random_uuid()` |
| `group_id` | `uuid` | not null |  |
| `created_by` | `uuid` | null |  |
| `type` | `text` | not null |  |
| `title` | `text` | not null |  |
| `start_date` | `date` | not null |  |
| `end_date` | `date` | not null |  |
| `goal_value` | `numeric` | null |  |
| `budget_amount` | `numeric` | null |  |
| `metric_field_id` | `uuid` | null |  |
| `record_limit` | `jsonb` | not null | `'{"mode": "none"}'::jsonb` |
| `icon` | `text` | null |  |
| `ranking_enabled` | `boolean` | not null | `false` |
| `created_at` | `timestamp with time zone` | not null | `now()` |
| `updated_at` | `timestamp with time zone` | not null | `now()` |
| `alarm_repeat_interval_min` | `integer` | null |  |
| `alarm_repeat_count` | `integer` | null |  |

정책:
- `challenges_select` (SELECT)

### `direct_room_names`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `group_id` | `uuid` | not null |  |
| `user_id` | `uuid` | not null |  |
| `name` | `text` | not null |  |
| `updated_at` | `timestamp with time zone` | not null | `app_now()` |

정책:
- `direct_room_names_select_own` (SELECT)

### `direct_rooms`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `group_id` | `uuid` | not null |  |
| `user_low` | `uuid` | null |  |
| `user_high` | `uuid` | null |  |
| `closed_at` | `timestamp with time zone` | null |  |
| `created_at` | `timestamp with time zone` | not null | `now()` |

정책:
- `direct_rooms_select` (SELECT)

### `group_bans`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `group_id` | `uuid` | not null |  |
| `user_id` | `uuid` | not null |  |
| `banned_by` | `uuid` | null |  |
| `created_at` | `timestamp with time zone` | not null | `now()` |

정책:
- `group_bans_select` (SELECT)

### `group_invites`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null | `gen_random_uuid()` |
| `group_id` | `uuid` | not null |  |
| `code` | `text` | not null |  |
| `created_by` | `uuid` | null |  |
| `expires_at` | `timestamp with time zone` | not null |  |
| `created_at` | `timestamp with time zone` | not null | `now()` |

정책:
- `group_invites_delete` (DELETE)
- `group_invites_select` (SELECT)

### `group_members`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `group_id` | `uuid` | not null |  |
| `user_id` | `uuid` | not null |  |
| `role` | `text` | not null | `'member'::text` |
| `joined_at` | `timestamp with time zone` | not null | `now()` |
| `left_at` | `timestamp with time zone` | null |  |
| `last_read_at` | `timestamp with time zone` | not null | `now()` |
| `chat_muted` | `boolean` | not null | `false` |
| `activity_muted` | `boolean` | not null | `false` |

정책:
- `group_members_select` (SELECT)

### `groups`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null | `gen_random_uuid()` |
| `name` | `text` | null |  |
| `created_by` | `uuid` | null |  |
| `created_at` | `timestamp with time zone` | not null | `now()` |
| `kind` | `text` | not null | `'group'::text` |

정책:
- `groups_select` (SELECT)

### `hidden_contents`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `target_type` | `text` | not null |  |
| `target_id` | `uuid` | not null |  |
| `hidden_at` | `timestamp with time zone` | not null | `app_now()` |
| `reason` | `text` | not null |  |

정책:
- `hidden_contents_deny_all` (ALL)

### `messages`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null | `gen_random_uuid()` |
| `group_id` | `uuid` | not null |  |
| `sender_id` | `uuid` | null |  |
| `type` | `text` | not null |  |
| `body` | `text` | null |  |
| `image_path` | `text` | null |  |
| `ref_id` | `uuid` | null |  |
| `ref_type` | `text` | null |  |
| `system_kind` | `text` | null |  |
| `created_at` | `timestamp with time zone` | not null | `now()` |
| `author_deleted` | `boolean` | not null | `false` |
| `reply_to_message_id` | `uuid` | null |  |
| `reply_to_record_id` | `uuid` | null |  |
| `reply_kind` | `text` | null |  |
| `note_id` | `uuid` | null |  |

정책:
- `messages_insert_own_text` (INSERT)
- `messages_select` (SELECT)

### `note_recipients`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `note_id` | `uuid` | not null |  |
| `recipient_id` | `uuid` | not null |  |
| `client_id` | `uuid` | null |  |
| `video_path` | `text` | null |  |
| `memo` | `text` | null |  |
| `captured_at` | `timestamp with time zone` | null |  |
| `replied_at` | `timestamp with time zone` | null |  |
| `reply_message_id` | `uuid` | null |  |
| `media_expired_at` | `timestamp with time zone` | null |  |

정책:
- `note_recipients_select` (SELECT)

### `notes`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null | `gen_random_uuid()` |
| `room_id` | `uuid` | not null |  |
| `sender_id` | `uuid` | not null |  |
| `body` | `text` | not null |  |
| `audience` | `text` | not null |  |
| `created_at` | `timestamp with time zone` | not null |  |
| `expires_at` | `timestamp with time zone` | not null |  |
| `message_id` | `uuid` | null |  |

정책:
- `notes_select` (SELECT)

### `profiles`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null |  |
| `nickname` | `text` | null |  |
| `avatar_url` | `text` | null |  |
| `large_text` | `boolean` | not null | `false` |
| `age_confirmed_at` | `timestamp with time zone` | null |  |
| `avatar` | `jsonb` | null |  |
| `activity_status` | `jsonb` | null |  |
| `last_seen_at` | `timestamp with time zone` | null |  |
| `created_at` | `timestamp with time zone` | not null | `now()` |
| `updated_at` | `timestamp with time zone` | not null | `now()` |
| `notify_chat` | `boolean` | not null | `true` |
| `notify_challenge` | `boolean` | not null | `true` |
| `notify_note` | `boolean` | not null | `true` |
| `notify_activity` | `boolean` | not null | `true` |

정책:
- `profiles_select` (SELECT)
- `profiles_update` (UPDATE)

### `push_outbox`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `bigint` | not null | `nextval('push_outbox_id_seq'::regclass)` |
| `user_id` | `uuid` | not null |  |
| `group_id` | `uuid` | null |  |
| `kind` | `text` | not null |  |
| `message_id` | `uuid` | null |  |
| `title` | `text` | not null |  |
| `body` | `text` | not null |  |
| `data` | `jsonb` | not null |  |
| `thread_id` | `text` | null |  |
| `created_at` | `timestamp with time zone` | not null | `app_now()` |
| `sent_at` | `timestamp with time zone` | null |  |
| `category_id` | `text` | null |  |
| `attempts` | `integer` | not null | `0` |
| `target_tokens` | `text[]` | null |  |

정책:
- `push_outbox_deny_all` (ALL)

### `push_tokens`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `token` | `text` | not null |  |
| `user_id` | `uuid` | not null |  |
| `platform` | `text` | not null |  |
| `updated_at` | `timestamp with time zone` | not null | `app_now()` |

정책:
- `push_tokens_delete` (DELETE)
- `push_tokens_select` (SELECT)
- `push_tokens_update` (UPDATE)

### `reactions`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null | `gen_random_uuid()` |
| `target_type` | `text` | not null |  |
| `record_id` | `uuid` | null |  |
| `message_id` | `uuid` | null |  |
| `reel_user_id` | `uuid` | null |  |
| `reel_challenge_id` | `uuid` | null |  |
| `reel_day_key` | `date` | null |  |
| `group_id` | `uuid` | not null |  |
| `user_id` | `uuid` | not null |  |
| `kind` | `text` | not null |  |
| `created_at` | `timestamp with time zone` | not null | `now()` |

정책:
- `reactions_select` (SELECT)

### `records`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null | `gen_random_uuid()` |
| `challenge_id` | `uuid` | not null |  |
| `user_id` | `uuid` | not null | `auth.uid()` |
| `video_path` | `text` | null |  |
| `thumb_path` | `text` | null |  |
| `media_expired_at` | `timestamp with time zone` | null |  |
| `duration_ms` | `integer` | not null |  |
| `captured_at` | `timestamp with time zone` | not null |  |
| `day_key` | `date` | not null |  |
| `values` | `jsonb` | not null | `'{}'::jsonb` |
| `created_at` | `timestamp with time zone` | not null | `now()` |
| `memo` | `text` | null |  |

정책:
- `records_insert` (INSERT)
- `records_select` (SELECT)

### `report_hides`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `user_id` | `uuid` | not null |  |
| `target_type` | `text` | not null |  |
| `target_id` | `uuid` | not null |  |
| `created_at` | `timestamp with time zone` | not null | `app_now()` |

정책:
- `report_hides_select` (SELECT)

### `reports`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | not null | `gen_random_uuid()` |
| `reporter_id` | `uuid` | not null |  |
| `target_type` | `text` | not null |  |
| `target_id` | `uuid` | not null |  |
| `target_author_id` | `uuid` | null |  |
| `group_id` | `uuid` | null |  |
| `reason` | `text` | not null |  |
| `detail` | `text` | null |  |
| `created_at` | `timestamp with time zone` | not null | `app_now()` |
| `notified_at` | `timestamp with time zone` | null |  |
| `last_notify_attempt_at` | `timestamp with time zone` | null |  |

정책:
- `reports_select` (SELECT)

### `storage_deletions`

RLS: 켜짐

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `bigint` | not null | `nextval('storage_deletions_id_seq'::regclass)` |
| `bucket` | `text` | not null |  |
| `path` | `text` | not null |  |
| `is_prefix` | `boolean` | not null | `false` |
| `created_at` | `timestamp with time zone` | not null | `now()` |
| `attempts` | `integer` | not null | `0` |
| `last_error` | `text` | null |  |
| `done_at` | `timestamp with time zone` | null |  |

정책:
- `storage_deletions_deny_all` (ALL)

## View

### `challenge_participants_public`

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `challenge_id` | `uuid` | null |  |
| `user_id` | `uuid` | null |  |
| `joined_at` | `timestamp with time zone` | null |  |

### `chat_messages`

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | null |  |
| `group_id` | `uuid` | null |  |
| `sender_id` | `uuid` | null |  |
| `type` | `text` | null |  |
| `body` | `text` | null |  |
| `image_path` | `text` | null |  |
| `ref_id` | `uuid` | null |  |
| `ref_type` | `text` | null |  |
| `system_kind` | `text` | null |  |
| `created_at` | `timestamp with time zone` | null |  |
| `author_deleted` | `boolean` | null |  |
| `reply_to_message_id` | `uuid` | null |  |
| `reply_to_record_id` | `uuid` | null |  |
| `reply_kind` | `text` | null |  |
| `note_id` | `uuid` | null |  |
| `is_blocked_sender` | `boolean` | null |  |

### `public_profiles`

| 컬럼 | 타입 | null | 기본값 |
|---|---|---|---|
| `id` | `uuid` | null |  |
| `nickname` | `text` | null |  |
| `avatar_url` | `text` | null |  |

## 함수

| 시그니처 | 반환 | 권한 |
|---|---|---|
| `accept_invite(p_code text)` | `uuid` | security definer |
| `alarm_weekdays_valid(p smallint[])` | `boolean` |  |
| `app_now()` | `timestamp with time zone` |  |
| `avatar_folder_readable(p_name text)` | `boolean` | security definer |
| `block_user(p_user_id uuid)` | `void` | security definer |
| `can_manage_challenge(p_challenge_id uuid)` | `boolean` | security definer |
| `challenge_alarm_block(p_challenge_id uuid, p_user_id uuid, p_day_key date, p_now timestamp with time zone)` | `text` | security definer |
| `challenge_alarm_push(p_run_id uuid)` | `void` | security definer |
| `challenge_alarm_tick()` | `jsonb` | security definer |
| `challenge_alarms_rules()` | `trigger` | security definer |
| `challenge_fields_limit()` | `trigger` |  |
| `challenge_participation_limit()` | `trigger` | security definer |
| `challenge_progress(p_challenge_id uuid)` | `TABLE(user_id uuid, days integer, streak integer, rate numeric, spent numeric, remaining numeric, total numeric)` |  |
| `challenge_ranking(p_challenge_id uuid)` | `TABLE(user_id uuid, rank integer, days integer, streak integer, rate numeric, total numeric, spent numeric, remaining numeric, remaining_ratio numeric, over_budget boolean)` | security definer |
| `challenge_streak(p_challenge_id uuid, p_user_id uuid)` | `integer` |  |
| `claim_push_batch()` | `TABLE(user_id uuid, title text, body text, data jsonb, thread_id text, category_id text, target_tokens text[], outbox_ids bigint[])` | security definer |
| `complete_onboarding(p_nickname text, p_avatar_url text)` | `void` | security definer |
| `countable_records(p_challenge_id uuid, p_user_id uuid)` | `TABLE(row_key text, day_key date, metric numeric)` | security definer |
| `create_challenge(p jsonb)` | `uuid` | security definer |
| `create_group(p_name text)` | `uuid` | security definer |
| `create_invite(p_group_id uuid)` | `text` | security definer |
| `create_note(p_room_id uuid, p_sender uuid, p_body text, p_audience text, p_recipients uuid[], p_now timestamp with time zone)` | `uuid` | security definer |
| `current_day_key()` | `date` |  |
| `day_key_of(ts timestamp with time zone)` | `date` |  |
| `day_reel(p_challenge_id uuid, p_user_id uuid, p_day_key date)` | `TABLE(record_id uuid, video_path text, thumb_path text, duration_ms integer, captured_at timestamp with time zone, "values" jsonb, video_expired boolean, memo text)` |  |
| `delete_account_data(p_user_id uuid)` | `void` | security definer |
| `delete_challenge(p_challenge_id uuid)` | `void` | security definer |
| `delete_group(p_group_id uuid)` | `void` | security definer |
| `delete_group_rows(p_group_id uuid)` | `void` | security definer |
| `delete_record(p_record_id uuid)` | `void` | security definer |
| `direct_room_name_for(p_group_id uuid, p_user_id uuid)` | `text` | security definer |
| `dismiss_challenge_alarm(p_run_id uuid)` | `void` | security definer |
| `enqueue_operator_notice(p_report_id uuid, p_operator_id uuid, p_title text, p_body text)` | `boolean` | security definer |
| `ensure_direct_room(p_other uuid)` | `uuid` | security definer |
| `expire_record_media()` | `integer` | security definer |
| `find_direct_room(p_other uuid)` | `uuid` | security definer |
| `forget_push_token(p_token text, p_user_id uuid)` | `void` | security definer |
| `group_members_close_direct()` | `trigger` | security definer |
| `group_members_direct_limit()` | `trigger` | security definer |
| `group_members_end_participation()` | `trigger` | security definer |
| `group_of_challenge(cid uuid)` | `uuid` | security definer |
| `handle_new_user()` | `trigger` | security definer |
| `has_blocked(p_blocker uuid, p_blocked uuid)` | `boolean` | security definer |
| `is_blocked_by_me(p_user_id uuid)` | `boolean` | security definer |
| `is_blocked_record_owner(p_record_id uuid)` | `boolean` | security definer |
| `is_closed_direct_room(gid uuid)` | `boolean` | security definer |
| `is_group_member(gid uuid)` | `boolean` | security definer |
| `is_group_owner(gid uuid)` | `boolean` | security definer |
| `is_hidden_for_me(p_type text, p_id uuid)` | `boolean` | security definer |
| `is_valid_field_options(kind text, options jsonb)` | `boolean` |  |
| `is_valid_record_limit(rl jsonb)` | `boolean` |  |
| `join_challenge(p_challenge_id uuid)` | `void` | security definer |
| `kick_member(p_group_id uuid, p_user_id uuid)` | `void` | security definer |
| `kick_notify_operator(p_report_id uuid)` | `void` | security definer |
| `kick_purge_storage()` | `void` | security definer |
| `kick_send_push()` | `void` | security definer |
| `leave_challenge(p_challenge_id uuid)` | `void` | security definer |
| `leave_group(p_group_id uuid)` | `void` | security definer |
| `list_group_bans(p_group_id uuid)` | `TABLE(user_id uuid, nickname text, avatar_url text, banned_at timestamp with time zone)` | security definer |
| `lock_group_as_owner(p_group_id uuid)` | `void` | security definer |
| `mark_read(p_group_id uuid)` | `void` | security definer |
| `member_day_clips(p_group_id uuid, p_challenge_id uuid, p_day_key date)` | `TABLE(user_id uuid, display_name text, "left" boolean, record_id uuid, challenge_id uuid, challenge_title text, challenge_icon text, captured_at timestamp with time zone, video_path text, thumb_path text, memo text, "values" jsonb, fields jsonb)` |  |
| `messages_after_insert_push()` | `trigger` | security definer |
| `messages_before_insert()` | `trigger` |  |
| `messages_reply_before_insert()` | `trigger` | security definer |
| `messages_reply_before_update()` | `trigger` |  |
| `my_blocks()` | `TABLE(user_id uuid, nickname text, avatar_url text, blocked_at timestamp with time zone)` | security definer |
| `my_challenge_cards()` | `TABLE(challenge_id uuid, group_id uuid, group_name text, type text, title text, custom_title text, icon text, start_date date, end_date date, goal_value numeric, budget_amount numeric, record_limit jsonb, days integer, streak integer, rate numeric, spent numeric, remaining numeric, total numeric, today_count integer, today_amount numeric, today_records jsonb, unit text)` |  |
| `my_day_clips(p_day date)` | `TABLE(record_id uuid, challenge_id uuid, group_id uuid, group_name text, title text, custom_title text, icon text, captured_at timestamp with time zone, "values" jsonb, fields jsonb, video_path text, thumb_path text, duration_ms integer, video_expired boolean, memo text)` | security definer |
| `my_records_by_month(p_month date)` | `TABLE(day_key date, challenge_id uuid, icon text, record_count integer)` | security definer |
| `my_records_fields_of(p_challenge_id uuid)` | `jsonb` | security definer |
| `my_records_page(p_cursor_captured_at timestamp with time zone, p_cursor_id uuid, p_limit integer)` | `TABLE(record_id uuid, challenge_id uuid, group_id uuid, group_name text, title text, custom_title text, icon text, captured_at timestamp with time zone, day_key date, "values" jsonb, fields jsonb, thumb_path text)` | security definer |
| `nickname_of(uid uuid)` | `text` | security definer |
| `note_reply_object_path_ok(p_name text)` | `boolean` | security definer |
| `notify_media_expiring()` | `integer` | security definer |
| `post_system_message(gid uuid, body text, ref_type text, ref_id uuid, kind text)` | `uuid` | security definer |
| `preview_invite(p_code text)` | `TABLE(group_id uuid, name text, member_count integer, expired boolean)` | security definer |
| `progress_row(p_challenge_id uuid, p_user_id uuid)` | `TABLE(days integer, streak integer, rate numeric, spent numeric, remaining numeric, total numeric)` |  |
| `purge_empty_day_reel(p_user_id uuid, p_challenge_id uuid, p_day_key date)` | `void` | security definer |
| `purge_old_reports()` | `integer` | security definer |
| `push_allowed(p_user uuid, p_kind text)` | `boolean` | security definer |
| `push_outbox_after_insert_kick()` | `trigger` | security definer |
| `push_outbox_room_title()` | `trigger` | security definer |
| `push_preview(p_body text)` | `text` |  |
| `queue_orphan_record_media()` | `integer` | security definer |
| `random_code(len integer)` | `text` |  |
| `receiver_title(p_challenge_id uuid, p_user_id uuid)` | `text` | security definer |
| `record_limit_full(p_challenge_id uuid, p_user_id uuid, p_at timestamp with time zone)` | `boolean` | security definer |
| `record_media_referenced(p_path text)` | `boolean` | security definer |
| `record_media_saved(p_name text)` | `boolean` | security definer |
| `records_after_insert()` | `trigger` | security definer |
| `records_before_insert()` | `trigger` | security definer |
| `records_direct_closed()` | `trigger` | security definer |
| `records_object_path_ok(p_name text)` | `boolean` | security definer |
| `records_stop_alarm_runs()` | `trigger` | security definer |
| `register_cron_jobs()` | `integer` | security definer |
| `register_push_token(p_token text, p_platform text, p_previous_token text)` | `void` | security definer |
| `rename_group(p_group_id uuid, p_name text)` | `void` | security definer |
| `report_content(p_target_type text, p_target_id uuid, p_reason text, p_detail text)` | `void` | security definer |
| `reports_after_insert()` | `trigger` | security definer |
| `retry_operator_notices()` | `integer` | security definer |
| `retry_push_devices(p_ids bigint[], p_tokens text[])` | `void` | security definer |
| `send_note(p_room_id uuid, p_body text, p_recipient_ids uuid[])` | `jsonb` | security definer |
| `set_activity_muted(p_group_id uuid, p_muted boolean)` | `void` | security definer |
| `set_challenge_alarms(p_challenge_id uuid, p_alarms jsonb, p_repeat_interval_min integer, p_repeat_count integer)` | `void` | security definer |
| `set_chat_muted(p_group_id uuid, p_muted boolean)` | `void` | security definer |
| `set_custom_title(p_challenge_id uuid, p_title text)` | `void` | security definer |
| `set_direct_room_name(p_group_id uuid, p_name text)` | `void` | security definer |
| `set_notify_settings(p_chat boolean, p_challenge boolean, p_note boolean, p_activity boolean)` | `void` | security definer |
| `set_updated_at()` | `trigger` |  |
| `shares_group_with(uid uuid)` | `boolean` | security definer |
| `social_target_group(p_target_type text, p_target_id uuid, p_reel_user_id uuid, p_reel_challenge_id uuid, p_reel_day_key date)` | `uuid` | security definer |
| `submit_note_reply(p_note_id uuid, p_client_id uuid, p_video_path text, p_memo text, p_captured_at timestamp with time zone)` | `uuid` | security definer |
| `succeed_owner(p_group_id uuid)` | `void` | security definer |
| `toggle_reaction(p_target_type text, p_target_id uuid, p_reel_user_id uuid, p_reel_challenge_id uuid, p_reel_day_key date, p_kind text)` | `boolean` | security definer |
| `transfer_owner(p_group_id uuid, p_new_owner uuid)` | `void` | security definer |
| `unban_member(p_group_id uuid, p_user_id uuid)` | `void` | security definer |
| `unblock_user(p_user_id uuid)` | `void` | security definer |
| `unclaim_push(p_ids bigint[])` | `void` | security definer |
| `unread_counts()` | `TABLE(group_id uuid, unread integer)` |  |
| `update_challenge(p_challenge_id uuid, p_patch jsonb)` | `void` | security definer |
| `validate_record_values(p_challenge_id uuid, p_values jsonb)` | `boolean` | security definer |
