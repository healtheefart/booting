-- 내 기록(10-my-records) MY-R5: 그룹을 나간 뒤에도 내가 올린 영상·썸네일은 서명받아 합칠 수 있게 한다.
-- 결정 #16(ADR-0021): Edge Function sign-my-clips 대신 Storage select 정책에 본인 소유 조건을 OR로 더한다.
-- permissive 정책은 OR로 합쳐지므로 M1의 records_objects_select(같은 그룹 현재 멤버)는 그대로 두고 정책을 하나 더한다.
-- 남이 올린 객체는 여전히 같은 그룹 현재 멤버만 읽는다. insert·update 정책은 바꾸지 않는다.
create policy records_objects_select_own on storage.objects
for select to authenticated
using (
  bucket_id = 'records'
  and owner = (select auth.uid())
);
