-- 정리 예약된 records 버킷 파일을 지우기 직전에 다시 확인하는 함수(#327).
-- queue_orphan_record_media(000808)가 예약한 뒤 purge-storage가 지우기 전에 그 경로를 가리키는 행이 생기면
-- 저장된 기록·답장의 영상이 사라진다. purge-storage는 records 버킷 단건 경로를 지우기 직전에 이 함수를 불러
-- true면 지우지 않고 예약을 끝낸 것으로 처리한다.
-- 기록 삭제·1년 정리·탈퇴 정리는 예약과 같은 트랜잭션에서 행을 지우거나 경로를 비우므로 이 확인에 걸리지 않는다.
-- 배포 순서: 이 마이그레이션을 먼저 적용하고 purge-storage를 배포한다. 반대면 records 단건 삭제가 모두 실패로 남는다.
-- 번호: 000808 바로 뒤(같은 #295 정리 흐름)라 8xx 구간에 둔다.
create or replace function public.record_media_referenced(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- 파일을 올린 사람(storage.objects.owner)과 그 행의 작성자가 같을 때만 저장된 것으로 본다.
  -- 지운 기록의 id를 같은 챌린지의 다른 사람이 다시 써서 행을 만들면 삭제·탈퇴로 지우기로 한 영상이 남기 때문이다.
  -- 업로드 정책이 owner = auth.uid()를 강제하므로 본인이 늦게 저장한 경우(#327)는 그대로 true다.
  with obj as (
    select o.owner from storage.objects o where o.bucket_id = 'records' and o.name = p_path
  )
  -- 기록: 파일 이름의 uuid가 기록 id다(records_before_insert의 invalid_media_path). id(기본 키)로 찾는다.
  select exists (
           select 1 from public.records r, obj
           where r.id = case
                          when split_part(p_path, '/', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|jpg)$'
                          then left(split_part(p_path, '/', 3), 36)::uuid
                        end
             and (r.video_path = p_path or r.thumb_path = p_path)
             and obj.owner = r.user_id
         )
      -- 쪽지 답장: {방}/notes/{쪽지 id}/{받는 사람}-{client_id}.mp4(submit_note_reply의 invalid_media_path).
      -- 쪽지 id로 기본 키 앞부분을 타고 찾는다.
      or exists (
        select 1 from public.note_recipients nr, obj
        where nr.note_id = case
                             when split_part(p_path, '/', 2) = 'notes'
                              and split_part(p_path, '/', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                             then split_part(p_path, '/', 3)::uuid
                           end
          and nr.video_path = p_path
          and obj.owner = nr.recipient_id
      );
$$;
revoke execute on function public.record_media_referenced(text) from public, anon, authenticated;
grant execute on function public.record_media_referenced(text) to service_role;
