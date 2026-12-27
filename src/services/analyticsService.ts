import { getTelegram } from './telegram'

/**
 * Configure your Supabase project credentials here (or via .env VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).
 * Anon/publishable key is safe in frontend because RLS blocks all direct table reads;
 * stats can ONLY be read via get_visit_stats(pin) verified server-side in PostgreSQL.
 */
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || ''
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || ''

const VISITOR_KEY = 'edemperm_visitor_uid_v1'
const ADMIN_PIN_KEY = 'edemperm_stats_pin_v1'

export type StatsPeriod = '24h' | '7d' | '30d' | 'all'

export interface PeriodCounters {
  visits: number
  unique: number
}

export interface VisitStatsPayload {
  summary: {
    today: PeriodCounters
    yesterday: PeriodCounters
    week: PeriodCounters
    month: PeriodCounters
    allTime: PeriodCounters
    online15m: number
  }
  series: Array<{
    label: string
    shortLabel: string
    visits: number
    unique: number
  }>
  platforms: Array<{
    platform: 'ios' | 'android' | 'desktop' | 'web'
    count: number
  }>
  routes: Array<{
    route: '530' | '175' | '153'
    count: number
  }>
}

export function isAnalyticsConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)
}

export function getSavedAdminPin(): string {
  try {
    return localStorage.getItem(ADMIN_PIN_KEY) || ''
  } catch {
    return ''
  }
}

export function saveAdminPin(pin: string): void {
  try {
    if (pin) localStorage.setItem(ADMIN_PIN_KEY, pin)
    else localStorage.removeItem(ADMIN_PIN_KEY)
  } catch {
    // noop
  }
}

function getVisitorId(): string {
  // Prefer stable Telegram user ID when opened inside Telegram Mini App
  const tg = getTelegram() as unknown as {
    initDataUnsafe?: { user?: { id?: number } }
  } | null
  const tgUserId = tg?.initDataUnsafe?.user?.id
  if (typeof tgUserId === 'number' && tgUserId > 0) {
    return `tg:${tgUserId}`
  }

  try {
    const existing = localStorage.getItem(VISITOR_KEY)
    if (existing) return existing
    const generated =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? `web:${crypto.randomUUID()}`
        : `web:${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem(VISITOR_KEY, generated)
    return generated
  } catch {
    return `web:anon-${Math.random().toString(36).slice(2, 8)}`
  }
}

function detectPlatform(): 'ios' | 'android' | 'desktop' | 'web' {
  const tgPlatform = (getTelegram()?.platform || '').toLowerCase()
  if (tgPlatform === 'ios') return 'ios'
  if (tgPlatform === 'android' || tgPlatform === 'android_x') return 'android'
  if (tgPlatform === 'tdesktop' || tgPlatform === 'macos' || tgPlatform === 'weba' || tgPlatform === 'webk') {
    return 'desktop'
  }
  const ua = navigator.userAgent || ''
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'web'
}

async function rpc<T>(fnName: string, body: Record<string, unknown>): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: SUPABASE_ANON_KEY,
  }
  // Legacy JWT anon keys (eyJ...) also use Authorization Bearer; new sb_publishable_ keys use apikey only
  if (SUPABASE_ANON_KEY.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`
  }

  const res = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    if (txt.includes('TOO_MANY_ATTEMPTS')) {
      throw new Error('TOO_MANY_ATTEMPTS')
    }
    if (txt.includes('INVALID_PIN')) {
      throw new Error('INVALID_PIN')
    }
    throw new Error(`HTTP ${res.status}`)
  }
  const contentLen = res.headers.get('content-length')
  if (res.status === 204 || contentLen === '0') {
    return undefined as T
  }
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

let trackedOpenThisSession = false

export function trackAppOpen(initialRoute = 'all'): void {
  if (trackedOpenThisSession || !isAnalyticsConfigured()) return
  trackedOpenThisSession = true
  rpc('record_visit', {
    p_visitor_id: getVisitorId(),
    p_platform: detectPlatform(),
    p_route_filter: initialRoute,
    p_event_type: 'open',
  }).catch(() => {
    // Silent fail — never disturb the user
  })
}

export function trackRouteSelect(route: 'all' | '530' | '175' | '153'): void {
  if (!isAnalyticsConfigured() || route === 'all') return
  rpc('record_visit', {
    p_visitor_id: getVisitorId(),
    p_platform: detectPlatform(),
    p_route_filter: route,
    p_event_type: 'route_select',
  }).catch(() => {
    // Silent fail
  })
}

export async function fetchVisitStats(
  pin: string,
  period: StatsPeriod
): Promise<VisitStatsPayload> {
  return rpc<VisitStatsPayload>('get_visit_stats', {
    p_pin: pin,
    p_period: period,
  })
}
