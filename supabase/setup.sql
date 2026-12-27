-- ============================================================================
-- Едем Пермь — Защищённая статистика посещений (Supabase SQL, Hardened)
-- Выполните целиком в Supabase -> SQL Editor -> New Query -> Run (Run without RLS)
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Таблица посещений
create table if not exists public.app_visits (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  visitor_id text not null,
  platform text not null default 'web',
  route_filter text not null default 'all',
  event_type text not null default 'open'
);

create index if not exists idx_app_visits_created_at
  on public.app_visits (created_at desc);

create index if not exists idx_app_visits_event_created
  on public.app_visits (event_type, created_at desc);

create index if not exists idx_app_visits_visitor_created
  on public.app_visits (visitor_id, event_type, created_at desc);

-- 2. Хранилище bcrypt-хэша пароля/PIN владельца (в открытом виде не хранится)
create table if not exists public.app_admin_config (
  id int primary key check (id = 1),
  admin_pin text,
  admin_pin_hash text
);

alter table public.app_admin_config add column if not exists admin_pin_hash text;
alter table public.app_admin_config alter column admin_pin drop not null;

-- ЗАМЕНИТЕ 'ЗАМЕНИ_НА_СВОЙ_ПАРОЛЬ' на свой секретный PIN или пароль (от 6 символов)
insert into public.app_admin_config (id, admin_pin, admin_pin_hash)
values (1, null, crypt('ЗАМЕНИ_НА_СВОЙ_ПАРОЛЬ', gen_salt('bf', 10)))
on conflict (id) do update
  set admin_pin = null,
      admin_pin_hash = excluded.admin_pin_hash;

-- 3. Журнал неудачных попыток входа (защита от брутфорса)
create table if not exists public.admin_auth_attempts (
  id bigserial primary key,
  attempted_at timestamptz not null default now()
);

create index if not exists idx_admin_auth_attempts_at
  on public.admin_auth_attempts (attempted_at desc);

-- 4. Закрываем прямой доступ к таблицам через RLS + REVOKE
alter table public.app_visits enable row level security;
alter table public.app_admin_config enable row level security;
alter table public.admin_auth_attempts enable row level security;

revoke all on public.app_visits from public, anon, authenticated;
revoke all on public.app_admin_config from public, anon, authenticated;
revoke all on public.admin_auth_attempts from public, anon, authenticated;

-- 5. Публичная RPC-функция записи визита с защитой от спама и флуда
create or replace function public.record_visit(
  p_visitor_id text,
  p_platform text default 'web',
  p_route_filter text default 'all',
  p_event_type text default 'open'
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_visitor text := left(coalesce(nullif(trim(p_visitor_id), ''), 'anon'), 64);
  v_platform text := case lower(coalesce(p_platform, 'web'))
    when 'ios' then 'ios'
    when 'android' then 'android'
    when 'desktop' then 'desktop'
    else 'web'
  end;
  v_route text := case coalesce(p_route_filter, 'all')
    when '530' then '530'
    when '175' then '175'
    when '153' then '153'
    else 'all'
  end;
  v_event text := case coalesce(p_event_type, 'open')
    when 'route_select' then 'route_select'
    else 'open'
  end;
  v_cooldown interval := case when v_event = 'open' then interval '60 seconds' else interval '5 seconds' end;
  v_recent_global int;
begin
  -- Антифлуд 1: глобальный лимит не более 120 записей в минуту (защита диска от спам-скриптов)
  select count(*) into v_recent_global
  from public.app_visits
  where created_at >= now() - interval '1 minute';

  if v_recent_global >= 120 then
    return;
  end if;

  -- Антифлуд 2: не чаще 1 'open' в минуту и 1 'route_select' в 5 сек от одного пользователя
  if exists (
    select 1
    from public.app_visits
    where visitor_id = v_visitor
      and event_type = v_event
      and created_at >= now() - v_cooldown
  ) then
    return;
  end if;

  insert into public.app_visits (visitor_id, platform, route_filter, event_type)
  values (v_visitor, v_platform, v_route, v_event);
end;
$$;

revoke all on function public.record_visit(text, text, text, text) from public;
grant execute on function public.record_visit(text, text, text, text) to anon, authenticated;

-- 6. Закрытая RPC-функция чтения статистики (bcrypt + блокировка брутфорса + время Перми UTC+5)
create or replace function public.get_visit_stats(
  p_pin text,
  p_period text default '7d'
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_pin_hash text;
  v_failed_recent int;
  v_tz text := 'Asia/Yekaterinburg';
  v_now_local timestamp := now() at time zone v_tz;
  v_today_start timestamptz := (date_trunc('day', v_now_local) at time zone v_tz);
  v_yesterday_start timestamptz := ((date_trunc('day', v_now_local) - interval '1 day') at time zone v_tz);
  v_week_start timestamptz := ((date_trunc('day', v_now_local) - interval '6 days') at time zone v_tz);
  v_month_start timestamptz := ((date_trunc('day', v_now_local) - interval '29 days') at time zone v_tz);
  v_period_start timestamptz;
  v_summary jsonb;
  v_series jsonb;
  v_platforms jsonb;
  v_routes jsonb;
begin
  -- Очищаем старые записи неудачных попыток (> 24 ч)
  delete from public.admin_auth_attempts where attempted_at < now() - interval '24 hours';

  -- Проверяем лимит неудачных попыток (макс. 5 за 15 минут)
  select count(*) into v_failed_recent
  from public.admin_auth_attempts
  where attempted_at >= now() - interval '15 minutes';

  if v_failed_recent >= 5 then
    raise exception 'TOO_MANY_ATTEMPTS';
  end if;

  select admin_pin_hash into v_pin_hash from public.app_admin_config where id = 1;
  if v_pin_hash is null or crypt(coalesce(p_pin, ''), v_pin_hash) <> v_pin_hash then
    insert into public.admin_auth_attempts default values;
    raise exception 'INVALID_PIN';
  end if;

  v_period_start := case p_period
    when '24h' then now() - interval '23 hours'
    when '30d' then v_month_start
    when 'all' then '2020-01-01'::timestamptz
    else v_week_start
  end;

  select jsonb_build_object(
    'today', jsonb_build_object(
      'visits', count(*) filter (where created_at >= v_today_start),
      'unique', count(distinct visitor_id) filter (where created_at >= v_today_start)
    ),
    'yesterday', jsonb_build_object(
      'visits', count(*) filter (where created_at >= v_yesterday_start and created_at < v_today_start),
      'unique', count(distinct visitor_id) filter (where created_at >= v_yesterday_start and created_at < v_today_start)
    ),
    'week', jsonb_build_object(
      'visits', count(*) filter (where created_at >= v_week_start),
      'unique', count(distinct visitor_id) filter (where created_at >= v_week_start)
    ),
    'month', jsonb_build_object(
      'visits', count(*) filter (where created_at >= v_month_start),
      'unique', count(distinct visitor_id) filter (where created_at >= v_month_start)
    ),
    'allTime', jsonb_build_object(
      'visits', count(*),
      'unique', count(distinct visitor_id)
    ),
    'online15m', count(distinct visitor_id) filter (where created_at >= now() - interval '15 minutes')
  )
  into v_summary
  from public.app_visits
  where event_type = 'open';

  if p_period = '24h' then
    with buckets as (
      select generate_series(
        date_trunc('hour', v_now_local) - interval '23 hours',
        date_trunc('hour', v_now_local),
        interval '1 hour'
      ) as bucket
    ),
    agg as (
      select
        date_trunc('hour', created_at at time zone v_tz) as bucket,
        count(*) as visits,
        count(distinct visitor_id) as uniq
      from public.app_visits
      where event_type = 'open'
        and created_at >= (date_trunc('hour', v_now_local) - interval '23 hours') at time zone v_tz
      group by 1
    )
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'label', to_char(b.bucket, 'HH24:00'),
        'shortLabel', to_char(b.bucket, 'HH24'),
        'visits', coalesce(a.visits, 0),
        'unique', coalesce(a.uniq, 0)
      ) order by b.bucket
    ), '[]'::jsonb)
    into v_series
    from buckets b
    left join agg a on a.bucket = b.bucket;

  elsif p_period = '30d' then
    with buckets as (
      select generate_series(
        date_trunc('day', v_now_local) - interval '29 days',
        date_trunc('day', v_now_local),
        interval '1 day'
      ) as bucket
    ),
    agg as (
      select
        date_trunc('day', created_at at time zone v_tz) as bucket,
        count(*) as visits,
        count(distinct visitor_id) as uniq
      from public.app_visits
      where event_type = 'open'
        and created_at >= v_month_start
      group by 1
    )
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'label', to_char(b.bucket, 'DD.MM'),
        'shortLabel', to_char(b.bucket, 'DD'),
        'visits', coalesce(a.visits, 0),
        'unique', coalesce(a.uniq, 0)
      ) order by b.bucket
    ), '[]'::jsonb)
    into v_series
    from buckets b
    left join agg a on a.bucket = b.bucket;

  elsif p_period = 'all' then
    with agg as (
      select
        date_trunc('month', created_at at time zone v_tz) as bucket,
        count(*) as visits,
        count(distinct visitor_id) as uniq
      from public.app_visits
      where event_type = 'open'
      group by 1
    )
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'label', to_char(a.bucket, 'MM.YYYY'),
        'shortLabel', to_char(a.bucket, 'MM.YY'),
        'visits', a.visits,
        'unique', a.uniq
      ) order by a.bucket
    ), '[]'::jsonb)
    into v_series
    from agg a;

  else
    with buckets as (
      select generate_series(
        date_trunc('day', v_now_local) - interval '6 days',
        date_trunc('day', v_now_local),
        interval '1 day'
      ) as bucket
    ),
    agg as (
      select
        date_trunc('day', created_at at time zone v_tz) as bucket,
        count(*) as visits,
        count(distinct visitor_id) as uniq
      from public.app_visits
      where event_type = 'open'
        and created_at >= v_week_start
      group by 1
    )
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'label', to_char(b.bucket, 'DD.MM'),
        'shortLabel', to_char(b.bucket, 'DD.MM'),
        'visits', coalesce(a.visits, 0),
        'unique', coalesce(a.uniq, 0)
      ) order by b.bucket
    ), '[]'::jsonb)
    into v_series
    from buckets b
    left join agg a on a.bucket = b.bucket;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object('platform', platform, 'count', cnt) order by cnt desc
  ), '[]'::jsonb)
  into v_platforms
  from (
    select platform, count(*) as cnt
    from public.app_visits
    where event_type = 'open' and created_at >= v_period_start
    group by platform
  ) p;

  select coalesce(jsonb_agg(
    jsonb_build_object('route', route_filter, 'count', cnt) order by cnt desc
  ), '[]'::jsonb)
  into v_routes
  from (
    select route_filter, count(*) as cnt
    from public.app_visits
    where event_type = 'route_select' and route_filter in ('530', '175', '153')
      and created_at >= v_period_start
    group by route_filter
  ) r;

  return jsonb_build_object(
    'summary', v_summary,
    'series', v_series,
    'platforms', v_platforms,
    'routes', v_routes
  );
end;
$$;

revoke all on function public.get_visit_stats(text, text) from public;
grant execute on function public.get_visit_stats(text, text) to anon, authenticated;
