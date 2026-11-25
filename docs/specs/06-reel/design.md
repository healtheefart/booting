# 06. 하루 영상 — 설계
> 상태: 초안(미정 반영 2026-11-10) · 관련 문서: [요구사항](requirements.md)

## 화면
| 경로 | 내용 | 깊이 | 수락 기준 |
|---|---|---|---|
| `app/challenge/[id]/reel/[userId]/[day].tsx` | 하루 영상 플레이어. `day`는 `YYYY-MM-DD` 형식의 day_key다 | 3 상세(챌린지 탭 → 챌린지 상세 → 하루 영상) | REEL-R1~R4, R9~R11 |

- 깊이는 탭 → 목록 → 상세 최대 3단계로 센다(core-beliefs 16). 챌린지 탭에서 카드를 누르고 멤버 카드를 누르면 되므로, 앱을 연 뒤 2번 눌러 볼 수 있다.
- 들어오는 곳: 챌린지 상세의 멤버별 "오늘" 카드, 채팅의 활동 소식 메시지, 내 기록 탭([10-my-records](../10-my-records/requirements.md)), (2차) 그룹 공간의 캐릭터. 그날 기록이 없으면 들어오는 곳 자체를 숨긴다(REEL-R9).
- 아래쪽 버튼: 다시 보기, 저장, 공유.
- 합치는 동안: 진행률(%)과 취소 버튼이 있는 하단 시트를 띄운다. 다른 화면으로 가도 합치기는 계속되고, 앱 전체에 작은 진행 배너를 띄운다. 끝나면 토스트로 알린다(REEL-R12).

## 데이터
- 원본 테이블: `records`(challenge_id, user_id, video_path, thumb_path, duration_ms, captured_at, day_key, values jsonb). day_key 계산과 1년 보관 정책은 [05-records](../05-records/requirements.md)를 따른다. 보관 기간이 지나 파일을 지운 기록은 `video_path`가 null이다(또는 05-records에서 정한 만료 표시).
- RPC `day_reel(p_challenge_id uuid, p_user_id uuid, p_day_key date)`
  - 돌려주는 값: record_id, video_path, thumb_path, duration_ms, captured_at, values, `video_expired bool`. 입력 항목 라벨과 단위는 돌려주지 않는다. 앱이 `challenge_fields`를 따로 조회해 오버레이에 붙인다.
  - 정렬: `captured_at asc`
  - `security invoker`로 둬서 `records`의 RLS를 그대로 적용한다. 차단한 사용자 제외 규칙은 [08-social](../08-social/design.md)을 따른다.
- Storage: 영상 버킷은 비공개다. 앱은 만료되지 않은 클립만 골라 `createSignedUrls(paths, 3600)`로 URL을 한 번에 받는다. 유효 시간은 1시간이다(REEL-R13). 그룹 멤버만 읽을 수 있게 Storage 정책을 건다(REEL-R2).
- 네이티브 모듈 `modules/clip-merger`
  - API: `merge(uris: string[], opts: { width: 720, height: 1280, outputName: string }): Promise<{ uri: string }>`, 진행률 이벤트 `onProgress(0~1)`, `cancel()`
  - iOS: `AVMutableComposition`에 비디오와 오디오 트랙을 차례로 붙이고 `AVAssetExportSession`으로 mp4를 내보낸다.
  - Android: Media3 Transformer의 `Composition`(EditedMediaItemSequence)으로 mp4를 만든다.
  - 입력 개수와 전체 길이에 상한이 없다(REEL-R5). 클립이 많아도 메모리가 늘지 않게 스트리밍 방식 내보내기를 쓴다.
  - 해상도나 방향이 다른 클립은 720x1280에 맞춰 레터박스로 맞춘다.
- 합치기 작업 상태는 앱 전역 Zustand 스토어(`mergeJobStore`)에 둔다. 작업 하나에 상태(downloading, merging, ready, saving, done, failed, canceled)와 진행률을 담고, 화면을 떠나도 유지한다. 앱이 종료되면 사라진다. 합치기 요청에는 `intent`(save·share·ask)를 담아, 합친 뒤 곧바로 저장·공유할지 사용자에게 물을지 정한다. `ready`는 합치기가 끝나 결과 파일이 준비된 상태다.
- 저장과 공유: `expo-media-library`(`saveToLibraryAsync`), `expo-sharing`(`shareAsync`). 시스템 공유 시트만 쓴다(REEL-R7).
- 파일 이름: `booting_<챌린지 제목>_<YYYY-MM-DD>.mp4`. 파일 이름에 쓸 수 없는 문자는 `_`로 바꾼다. 챌린지 제목은 내 화면 기준이라 내 개인 제목(`custom_title`)이 있으면 그것을 쓴다.

## 흐름
1. 화면에 들어오면 TanStack Query로 `day_reel`을 부르고, 만료되지 않은 클립의 서명 URL을 한 번에 받는다.
2. `expo-video` 플레이어 A와 B를 만든다. A가 i번째를 재생하는 동안 B는 i+1번째를 미리 불러 둔다. 끝나면 둘의 역할을 바꾼다.
   - 만료된 클립이나 불러오지 못한 클립은 1.5초 동안 안내 카드("보관 기간이 지난 영상", "불러오지 못한 클립")를 보여 준 뒤 다음 클립으로 넘어간다(REEL-R10, R11).
   - 서명 URL이 만료되어 403이 오면 그 클립의 URL을 다시 받아 한 번 더 시도한다.
3. 오버레이: 현재 클립의 `captured_at`(KST HH:mm)과 `values`를 `challenge_fields`의 라벨·단위로 꾸며 보여 준다.
4. 저장·공유
   1. 만료되지 않은 클립을 캐시 폴더에 내려받는다(진행률의 0~40%).
   2. `clip-merger.merge`로 합친다(40~95%).
   3. 저장이면 권한을 확인한 뒤 `saveToLibraryAsync`, 공유면 `shareAsync`를 부른다.
   4. 끝나면, 또는 취소·실패하면 임시 파일을 지운다(REEL-R13).
5. 앱을 시작할 때 이전에 남은 합치기 임시 폴더가 있으면 지운다(REEL-R12).

## 엣지 케이스
- 기록이 1개인 날: 미리 불러오기 없이 재생한다. 합치기는 한 개짜리로 그대로 한다.
- 모든 클립이 만료된 날: 플레이어는 안내만 보여 주고, 저장·공유 버튼은 비활성화한다.
- 하루 도중 새 기록이 추가된 경우: 화면에 다시 들어오거나 당겨서 새로고침하면 반영된다.
- 클립에 오디오 트랙이 없으면 무음 구간으로 채워 전체 길이와 싱크를 맞춘다.
- 저장 공간이 부족하면 오류를 내고 임시 파일을 지운다(REEL-R8).
- 합치는 중에 앱이 백그라운드로 가면 OS가 작업을 멈출 수 있다. 돌아왔을 때 실패로 처리하고 다시 시도하게 한다.
- 합치기 작업은 동시에 하나만 돌린다. 진행 중에 새 요청이 오면 "이미 합치는 중"이라고 알린다.
- 화면을 떠날 때 플레이어를 반드시 해제한다. 해제하지 않으면 메모리가 샌다.
- 그룹에서 나간 멤버의 하루 영상: 기록이 남아 있으므로 그룹원은 계속 볼 수 있다([02-groups](../02-groups/requirements.md)).

## 테스트
| 수락 기준 | 방법 |
|---|---|
| REEL-R1 | pgTAP(test:db): 다른 사용자, 다른 챌린지, 다른 day_key의 기록이 섞이지 않는지, 정렬이 맞는지 |
| REEL-R2 | pgTAP(test:db): 그룹 멤버가 아니면 0행, Storage 정책에서 읽기 거부 |
| REEL-R3 | 기기 E2E: 클립 5개를 이어 볼 때 끊김이 없는지 눈으로 확인 |
| REEL-R4 | Jest: 오버레이 표시 함수(KST 시각 변환, 숫자 단위·통화 표기) |
| REEL-R5 | 기기 E2E(iOS·Android): 클립 30개를 합친 mp4가 소리와 함께 갤러리에서 끝까지 재생되는지, 처리 시간 측정 |
| REEL-R6, R7 | 기기 E2E: 권한 허용·거부, 시스템 공유 시트로 카톡 공유, 파일 이름 확인. Jest: 파일 이름 생성 함수 |
| REEL-R8, R12 | Jest: `mergeJobStore` 상태 전이(실패, 취소, 화면 이동 후 계속). 기기 E2E: 비행기 모드에서 저장, 합치는 중 다른 화면 이동 |
| REEL-R9 | Jest: 진입점 표시 조건. 기기 E2E: 기록 없는 날 버튼 없음 |
| REEL-R10, R11 | Jest: 플레이어 큐가 실패·만료 클립을 건너뛰는지. pgTAP: `video_expired` 값 |
| REEL-R13 | Jest: 완료·취소·실패 후 임시 파일 정리 호출. 단위 테스트: 서명 URL 3600초, 403 응답 시 재발급 |
