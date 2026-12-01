# 02. 그룹·초대 — 설계
> 관련 문서: [요구사항](requirements.md) · [보안](../../SECURITY.md)

## 화면
| 경로 | 내용 | 깊이 | 기준 |
|---|---|---|---|
| `app/(tabs)/groups/index.tsx` | 내 그룹 목록, 그룹 만들기 버튼 | 1 탭(하단 두 번째) | GRP-R2 |
| `app/(modals)/group-new.tsx` | 그룹 이름 입력 | 모달 | GRP-R1 |
| `app/group/[id]/index.tsx` | 그룹 홈. 위쪽 구분 [채팅] [챌린지](M3에서 [챙겨주기]를 더한다). 처음 열면 [채팅]이고, `?tab=chat\|challenges`로 고를 수 있다. M1은 챌린지 목록만, 채팅은 M2에서 붙인다([03-chat 설계](../03-chat/design.md)) | 2 목록(그룹 탭 → 그룹 홈·채팅) | GRP-R3 |
| `app/(modals)/group-info/[id].tsx` | 멤버 목록, 초대하기, 나가기. owner에게만 이름 변경·내보내기·방장 넘기기·그룹 삭제 | 모달 | GRP-R4, R5, R9, R10, R12~R15 |
| `app/invite/[code].tsx` | 초대 미리보기(그룹 이름, 인원)와 참여 버튼. 모달로 표시 | 모달 | GRP-R6, R7, R8, R18 |
| 웹 `https://<도메인>/invite/{code}` | 앱 미설치 시 스토어 안내 정적 페이지(무료 정적 호스팅) | - | GRP-R19 |

깊이는 탭 → 목록 → 상세 최대 3단계로 센다(core-beliefs 16). 만들기·정보·초대처럼 끝나면 돌아오는 흐름은 모달이라 세지 않는다.

코드 위치: `src/features/groups/`, `src/lib/deeplink.ts`

## 데이터
**`groups`**: `id` uuid PK, `name` text not null `check (char_length(trim(name)) between 1 and 20)`, `created_by` uuid → profiles, `created_at`. 대표 이미지 컬럼은 두지 않는다(GRP-R17).

**`group_members`**: `group_id`, `user_id`, `role` text check in ('owner','member'), `joined_at`, `left_at` timestamptz null. PK (`group_id`, `user_id`).
- 현재 멤버 = `left_at is null`. 나가거나 내보내지면 행을 지우지 않고 `left_at`을 기록한다. 그래서 과거 작성자의 닉네임을 계속 보여 줄 수 있다(GRP-R16). 다시 초대로 들어오면 `left_at = null`, `joined_at = now()`, `role = 'member'`로 되돌린다.
- 그룹당 owner 한 명: partial unique index `on group_members(group_id) where role = 'owner' and left_at is null` (GRP-R12).
- 03-chat이 쓰는 `last_read_at`, `chat_muted`도 이 테이블에 있다([03-chat 설계](../03-chat/design.md)).

**`group_invites`**: `id`, `group_id`, `code` text unique(무작위 base62, 길이는 M1에서 정함), `created_by`, `expires_at` timestamptz, `created_at`

**헬퍼 함수**: `is_group_member(gid uuid) returns boolean` — security definer, `search_path = ''` 고정, `auth.uid()` 기준, `left_at is null`인 행만 멤버로 본다. 모든 그룹 데이터 RLS가 이 함수를 쓴다(RLS 정책 안에서 `group_members`를 다시 조회하면 재귀가 생기므로 함수로 감싼다).

**RLS**
| 테이블 | select | insert | update | delete |
|---|---|---|---|---|
| `groups` | `is_group_member(id)` | RPC만 | RPC만(`rename_group`, owner 확인) | RPC만(`delete_group`) |
| `group_members` | `is_group_member(group_id)`(나간 멤버 행 포함, 닉네임 표시용) | RPC만 | 본인 행의 `last_read_at`, `chat_muted`만 | RPC만(그룹 삭제 cascade) |
| `group_invites` | `is_group_member(group_id)` | RPC만(`create_invite`, [ADR-0015](../../design-docs/decisions/ADR-0015-invite-rpc-only.md)) | 불가 | 만든 사람 |

**RPC** (모두 security definer, `search_path` 고정, 첫 줄에서 `auth.uid()` 확인)
- `create_group(name text) returns uuid`: 현재 그룹 수 확인(10개, `group_limit_reached`) → groups INSERT + owner 멤버 INSERT (GRP-R1, R17, R18)
- `create_invite(gid uuid) returns text`: 멤버인지 확인 → 호출할 때마다 새 코드 생성, `expires_at = now() + interval '7 days'`. 사용 횟수는 세지 않는다 (GRP-R4)
- `preview_invite(code text) returns (group_id, name, member_count, expired boolean)`: 멤버가 아니어도 코드로 미리보기 가능. 코드가 없으면 빈 결과 (GRP-R6, R7)
- `accept_invite(code text) returns uuid`: 초대 행 확인 → 만료 확인 → `select ... from groups where id = gid for update`로 그룹 잠금 → 인원 수 확인(30) → 이미 현재 멤버면 그대로 group_id 반환 → 사용자의 현재 그룹 수 확인(10개) → INSERT 또는 나갔던 행 복귀 → system 메시지 INSERT (GRP-R6, R7, R8, R11, R18)
- `leave_group(gid uuid)`: 그룹 행 잠금 → 남은 현재 멤버가 본인뿐이면 `delete_group` 내부 처리 → 아니면 `left_at = now()` → system 메시지 → 본인이 owner였으면 `succeed_owner(gid)` (GRP-R10, R15)
- `succeed_owner(gid uuid)`(내부 함수): 현재 멤버 가운데 `joined_at`이 가장 이른 사람을 owner로 → "OO님이 방장이 되었어요" system 메시지. 탈퇴(08-social)도 이 함수를 쓴다 (GRP-R15)
- `transfer_owner(gid uuid, new_owner uuid)`: 호출자가 owner인지 확인 → 대상이 현재 멤버인지 확인 → 두 행 역할 교체(한 트랜잭션) (GRP-R15)
- `kick_member(gid uuid, target uuid)`: owner 확인 → 본인은 대상이 될 수 없음 → 대상 `left_at = now()` → "OO님을 내보냈어요" system 메시지 (GRP-R13)
- `rename_group(gid uuid, name text)`: owner 확인 → 이름 규칙 확인 (GRP-R12, R17)
- `delete_group(gid uuid)`: owner 확인 → 지울 Storage 경로 접두사(`{group_id}/`)를 `storage_deletions`에 넣음 → 그룹 행 삭제(하위 테이블은 on delete cascade) (GRP-R14)

**Storage 파일 삭제**: DB cascade는 Storage 객체를 지우지 않는다. `storage_deletions(bucket, path, is_prefix bool, created_at)`(05-records와 같은 테이블. `bucket`은 `records`·`avatars`·`chat-images`(M5). 그룹 삭제는 `records`·`chat-images` 버킷마다 `{group_id}/` 접두사 행 하나, 기록 삭제는 파일 경로)를 pg_cron이 몇 분마다 읽고 Edge Function이 Storage API로 해당 경로의 영상·썸네일·사진을 지운다. 마지막 멤버가 나갈 때와 그룹 삭제 때 쓴다(GRP-R10, R14).

오류는 `raise exception using errcode = 'P0001', message = 'invite_expired' | 'group_full' | 'invite_not_found' | 'group_limit_reached' | 'not_owner'` 처럼 코드로 돌려주고, 앱이 코드별 한국어 문구로 바꾼다.

**내보낸 멤버**: `group_bans(group_id, user_id, banned_by, created_at, primary key(group_id, user_id))`. `kick_member`가 행을 넣고, `accept_invite`는 행이 있으면 거절한다. `unban_member(gid, uid)`는 owner만 호출할 수 있다. RLS는 owner만 select할 수 있다(GRP-R20).


## 흐름
1. **초대 보내기**: info 화면 → `create_invite`(누를 때마다 새 코드) → 링크 `https://<도메인>/invite/{code}` 생성 → 카카오 공유 SDK(템플릿: 그룹 이름, 버튼 "참여하기") 또는 `expo-sharing`/Share API.
2. **링크 열기**:
   - 앱 설치됨: Universal/App Link → Expo Router가 `app/invite/[code]`로 연다. `booting://invite/{code}`도 같은 경로.
   - 앱 미설치: 도메인의 정적 페이지가 기기에 맞는 스토어로 안내한다(GRP-R19). 설치 후 코드를 자동으로 이어받는 기능(deferred deep link)은 1차 범위 밖이고, 사용자가 링크를 다시 누른다.
3. **로그인 전 수신**: `src/lib/deeplink.ts`가 대기 중인 초대 코드를 Zustand(영속)에 저장 → 온보딩이 끝나면 `invite/[code]`로 이동 (GRP-R6).
4. **참여**: `preview_invite` → 참여 버튼 → `accept_invite` → 그룹 목록 쿼리 무효화 → `group/[id]`로 이동.
5. **나가기**: 확인 다이얼로그(owner면 "먼저 방장을 넘길까요?" 선택지, 마지막 멤버면 "그룹과 모든 기록이 지워져요" 경고) → `leave_group` → 해당 그룹 Realtime 채널 해제, `['group', id]` 쿼리 제거 → 그룹 목록.

6. **owner 관리**: info 화면에서 owner에게만 이름 변경, 멤버별 "내보내기"·"방장 넘기기", 그룹 삭제(두 번 확인)를 보여 준다. 권한은 RPC가 다시 확인한다.
7. **(나감) 표시**: 메시지·기록 작성자의 `group_members.left_at`이 있으면 이름 옆에 "(나감)"을 붙인다.

## 엣지 케이스
- 29명인 그룹에 두 사람이 동시에 수락한다. 그룹 행 잠금으로 한 명만 성공하고 다른 한 명은 `group_full`을 받는다.
- 초대 코드를 만든 사람이 그룹을 나가도 코드는 만료 전까지 유효하다(코드는 그룹에 속한다).
- owner가 나가는 순간 다른 멤버도 동시에 나가면, 그룹 행 잠금으로 순서를 정해 현재 멤버가 있는 한 owner가 한 명 남게 한다.
- 그룹 10개에 속한 사람이 초대 링크를 열면 미리보기는 보여 주되 참여할 때 `group_limit_reached` 안내를 한다. 나간 그룹은 개수에 세지 않는다.
- 그룹 삭제 직후 다른 멤버가 보던 화면은 RLS 때문에 빈 결과가 된다. 앱은 "삭제된 그룹이에요"를 보여 준다.
- 나간 멤버가 다시 초대로 들어오면 같은 행을 되살리므로 "(나감)" 표시가 사라진다. 내보낸 멤버의 재참여 허용 여부는 미정이다.
- 만료 1초 전에 미리보기를 열고 만료 후에 참여를 누르면, `accept_invite`가 다시 확인해서 거부한다.
- 같은 링크를 두 번 눌러 수락이 중복 요청되면, 두 번째는 "이미 멤버"로 처리되어 오류 없이 같은 화면으로 간다.
- 나가기 직후 남아 있는 Realtime 이벤트나 푸시를 누르면 RLS 때문에 빈 화면이 된다. 앱은 "더 이상 이 그룹의 멤버가 아니에요"를 보여 준다.

## 테스트
| 대상 | 방법 | 기준 |
|---|---|---|
| 딥링크 파싱(`https://.../invite/x`, `booting://invite/x`) | Jest | GRP-R5, R6 |
| 로그인 전 초대 코드 보관과 온보딩 후 이동 | Jest | GRP-R6 |
| RPC 오류 코드 → 한국어 문구 매핑 | Jest | GRP-R7, R8 |
| `create_group` 트랜잭션, owner 역할, 그룹 이름 1~20자 | pgTAP | GRP-R1, R17 |
| owner만 이름 변경·내보내기·삭제, 멤버도 초대 가능, owner 한 명 제약 | pgTAP | GRP-R12, R13, R14 |
| 위임, owner 나가기 시 가장 오래된 멤버 승계 | pgTAP | GRP-R15 |
| 마지막 멤버 나가기·그룹 삭제 시 하위 데이터 삭제와 `storage_deletions` 등록 | pgTAP | GRP-R10, R14 |
| 1인당 10개 상한(만들기·수락, 나간 그룹 제외) | pgTAP | GRP-R18 |
| 같은 초대 코드로 여러 명 가입 | pgTAP | GRP-R4 |
| 나간 멤버 메시지 유지, `left_at` 기준 "(나감)" 판정 | Jest + pgTAP | GRP-R16 |
| 비멤버의 groups/members/invites 조회 불가 | pgTAP | GRP-R3 |
| 만료·없는 코드 거부, 7일 만료값 | pgTAP | GRP-R4, R7 |
| 30명 상한(동시 수락 포함), 중복 수락 | pgTAP | GRP-R6, R8 |
| 나가기 후 접근 불가, system 메시지 생성 | pgTAP | GRP-R10, R11 |
| 카카오톡으로 받은 링크로 앱 열기와 참여(iOS, Android), 로그인 전 수신 | 기기 E2E | GRP-R5, R6 |
| 앱 미설치 기기에서 링크 열기 → 스토어 안내 페이지 | 기기 E2E | GRP-R19 |
