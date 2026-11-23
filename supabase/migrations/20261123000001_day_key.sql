-- 하루(day_key) 규칙: KST 새벽 4시 경계. 앱 src/lib/day-key와 같은 케이스 파일로 테스트한다(REC-R8, core-beliefs 12).

-- 현재 시각. 운영에서는 app.now를 설정하지 않으므로 now()와 같다. test:db는 app.now로 시각을 고정한다.
create or replace function public.app_now()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(current_setting('app.now', true), '')::timestamptz, now())
$$;

-- 촬영 시각 → day_key. 'Asia/Seoul'로 바꾼 뒤 4시간을 빼서 날짜만 남긴다(세션 시간대와 무관).
create or replace function public.day_key_of(ts timestamptz)
returns date
language sql
immutable
set search_path = ''
as $$
  select ((ts at time zone 'Asia/Seoul') - interval '4 hours')::date
$$;

create or replace function public.current_day_key()
returns date
language sql
stable
set search_path = ''
as $$
  select public.day_key_of(public.app_now())
$$;
