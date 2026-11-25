# 용어집

코드, 문서, UI 문구에서 같은 개념은 같은 말을 쓴다. 코드 식별자는 오른쪽 열을 쓴다.

| 용어 | 뜻 | 코드 식별자 |
|---|---|---|
| 그룹(방) | 초대받은 사람들이 채팅, 챌린지, 챙겨주기를 함께 하는 단위. 최대 30명 | `groups`, `group_members` |
| 초대 코드 | 그룹에 들어오는 링크의 코드. 7일 후 만료 | `group_invites.code` |
| 챌린지 | 그룹 안에서 기간을 정해 함께 기록하는 활동 | `challenges` |
| 인증형 | 목표 횟수를 채우는 챌린지 | `type = 'proof'` |
| 예산형 | 기간 예산에서 금액을 차감하는 챌린지 | `type = 'budget'` |
| 누적 수치형(누적형) | 목표치까지 숫자를 쌓는 챌린지 | `type = 'accumulate'` |
| 기본 제목 | 챌린지를 만든 사람이 정한 제목. 그룹 화면과 채팅에 쓴다 | `challenges.title` |
| 내 제목(개인 제목) | 참여자가 자기에게만 보이게 정한 제목. 내 화면과 나에게 오는 푸시에 쓴다 | `challenge_participants.custom_title` |
| 챌린지 아이콘 | 챌린지마다 고를 수 있는 이모지 하나(선택). 챌린지 탭과 내 기록 캘린더에 표시한다 | `challenges.icon` |
| 랭킹 켜기 | 챌린지마다 랭킹을 보여 줄지 정하는 설정. 기본은 꺼짐 | `challenges.ranking_enabled` |
| 입력 항목 | 만드는 사람이 정의한 기록용 필드(숫자, 짧은 텍스트, 선택지, 예/아니오) | `challenge_fields` |
| 집계 대상 항목 | 예산형·누적형에서 합산하는 숫자 항목. 반드시 하나 지정 | `challenges.metric_field_id` |
| 기록 제한 | 제한 없음, 하루 N회, N시간 간격. 시스템 상한은 하루 30개 | `challenges.record_limit` |
| 기록 | 앱 카메라로 찍은 2~5초 영상과 입력값 | `records` |
| 클립 | 기록 하나에 딸린 영상 파일 | `records.video_path` |
| 하루(day_key) | KST 새벽 4시부터 다음 날 새벽 4시까지. 3:59 기록은 전날이다 | `records.day_key` |
| 하루 영상 | 한 사람이 한 챌린지에서 그날 찍은 클립을 이어 붙인 것 | `day_reel` |
| 합치기 | 하루 영상을 기기 안에서 mp4 하나로 만드는 것 | `clip-merger` |
| 챙겨주기 | 보호자가 보내면 바로 한 번 가고, 받는 사람이 확인할 때까지 정한 간격·횟수로 다시 알리는 일회성 알림. 일정(요일·시각)은 없다 | `care_reminders` |
| 보호자 | 챙겨주기를 보낸 사람 | `care_reminders.sender_id` |
| 받는 사람 | 챙겨주기를 받는 사람 | `care_reminders.receiver_id` |
| 확인 | 받는 사람이 챙겨주기를 확인한 것 | `acknowledge_reminder`, `acknowledged_at` |
| 다시 알리기 | 확인할 때까지 정한 간격(1~60분)마다 챙겨주기를 다시 보내는 것. 첫 알림을 포함해 총 1~10회 | `repeat_interval_min`, `max_repeats` |
| 미확인 | 다시 알리기 횟수를 다 채워도 확인하지 않은 상태 | `care_reminders.status = 'missed'` |
| 그만 받기 | 받는 사람이 그 그룹에서 특정 보호자의 챙겨주기를 더 받지 않기로 하는 것. 수락 절차는 없다. "다시 받기"로 되돌린다 | `care_stops`, `stop_care_from`, `resume_care_from` |
| 취소(챙겨주기) | 보호자가 다시 알리는 중인 챙겨주기를 멈추는 것. 받는 사람에게 알리지 않는다 | `cancel_care`, `status = 'canceled'` |
| 찌르기 | 오늘 아직 기록하지 않은 참여자에게 기록을 재촉하는 푸시. 같은 대상에게 1시간에 1회 | `nudges` |
| 푸시 토큰 | 기기마다 하나씩 있는 푸시 주소. 한 사람이 여러 개를 가질 수 있다 | `push_tokens` |
| 채팅 알림 끄기 | 그룹별로 채팅·활동 소식 푸시를 끄는 설정. 챙겨주기와 찌르기는 꺼지지 않는다 | `group_members.chat_muted` |
| 올리는 중 | 기기 대기열에 있고 아직 서버에 올라가지 않은 기록 | (앱 로컬 상태) |
| 나간 멤버 | 그룹을 나간 사람. 메시지와 기록은 남고 이름 옆에 "(나감)"이 붙는다 | `group_members.left_at`(가칭) |
| 탈퇴한 사용자 | 계정을 삭제한 사람. 메시지와 댓글만 이 이름으로 남는다 | - |
| 챌린지 탭 | 첫 화면. 내가 참여 중인 챌린지를 모든 그룹에서 모아 보고 바로 기록하는 하단 탭 | `src/features/challenge-tab` |
| 내 기록 | 내 모든 챌린지 기록을 목록과 캘린더로 보는 하단 탭 | `src/features/my-records` |
| 활동 소식 | 기록이 생기면 채팅에 자동으로 올라가는 system 메시지 | `messages.type = 'system'` |
| 큰 글씨 모드 | 전 연령 대응용 글자 크기 확대 설정 | `profiles.large_text` |
| 그룹 공간 | 2차 업데이트의 캐릭터 공간 | (2차) |
