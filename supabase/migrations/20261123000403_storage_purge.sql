-- Storage 삭제 예약(storage_deletions) 처리 상태. purge-storage Edge Function(service_role)이 갱신한다.
-- RLS는 M1·M4 그대로 켜 있고 정책(deny all)만 있어 앱 사용자는 읽지도 쓰지도 못한다.
alter table public.storage_deletions
  add column attempts int not null default 0,
  add column last_error text,
  add column done_at timestamptz;

-- 아직 처리 안 된 행을 id 순으로 빠르게 찾는다(fetchPending).
create index storage_deletions_pending_idx on public.storage_deletions (id) where done_at is null;
