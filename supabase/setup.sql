-- ============================================================================
-- Едем Пермь — Статистика посещений для Telegram Mini App (Supabase SQL)
-- Выполните целиком в Supabase -> SQL Editor -> New Query -> Run
-- ============================================================================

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

-- 2. Секретный PIN-код для доступа к панели статистики
--    ПОМЕНЯЙТЕ '59530' НА СВОЙ СЕКРЕТНЫЙ PIN-КОД перед запуском!
create table if not exists public.app_admin_config (
  id int primary key check (id = 1),
  admin_pin text not null
);

insert into public.app_admin_config (id, admin_pin)
values (1, '59530')
on conflict (id) do update set admin_pin = excluded.admin_pin;

-- 3. Включаем RLS и ЗАПРЕЩАЕМ прямое чтение/запись таблиц извне
alter table public.app_visits enable row level security;
alter table public.app_admin_config enable row level security;

revoke all on public.app_visits from anon, authenticated;
revoke all on public.app_admin_config from anon, authenticated;

-- 4. Публичная RPC-функция записи визита / выбора маршрута
create or replace function public.record_visit(
  p_visitor_id text,
  p_platform text default 'web',
  p_route_filter text default 'all',
  p_event_type text default 'open'
)
returns void
language plpgsql
security definer
set search_path = public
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
begin
  insert into public.app_visits (visitor_id, platform, route_filter, event_type)
  values (v_visitor, v_platform, v_route, v_event);
end;
$$;

grant execute on function public.record_visit(text, text, text, text) to anon, authenticated;

-- 5. Закрытая RPC-функция получения статистики (строго по PIN-коду, часовой пояс Перми UTC+5)
create or replace function public.get_visit_stats(
  p_pin text,
  p_period text default '7d'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_real_pin text;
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
  select admin_pin into v_real_pin from public.app_admin_config where id = 1;
  if v_real_pin is null or coalesce(p_pin, '') <> v_real_pin then
    raise exception 'INVALID_PIN';
  end if;

  v_period_start := case p_period
    when '24h' then now() - interval '23 hours'
    when '30d' then v_month_start
    when 'all' then '2020-01-01'::timestamptz
    else v_week_start
  end;

  -- Сводные KPI по окнам времени (только события 'open')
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

  -- График для выбранного периода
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
    -- 7d (default)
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

  -- Разбивка по платформам за выбранный период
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

  -- Популярные маршруты за выбранный период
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

grant execute on function public.get_visit_stats(text, text) to anon, authenticated;
