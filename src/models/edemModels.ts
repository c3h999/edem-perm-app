export type TrackedRouteId = '530' | '175' | '153'

export interface TrackedRouteDef {
  id: TrackedRouteId
  number: TrackedRouteId
  title: string
  knownUUID: string
  color: string
}

export const PERM_RED = '#E31E24'

export const TRACKED_ROUTES: TrackedRouteDef[] = [
  {
    id: '530',
    number: '530',
    title: 'Пермь — Добрянка',
    knownUUID: '428a99ca-b1a1-11ed-8a51-02c7547b23d9',
    color: '#2563EB',
  },
  {
    id: '175',
    number: '175',
    title: 'Пермь — Полазна',
    knownUUID: 'a310925c-68cd-11ee-a29b-02c7542039f8',
    color: '#EA580C',
  },
  {
    id: '153',
    number: '153',
    title: 'Пермь — Дивья',
    knownUUID: 'd3a15864-b1dc-11ed-a92c-02c7547b23d9',
    color: '#16A34A',
  },
]

export const ROUTE_BY_ID: Record<TrackedRouteId, TrackedRouteDef> = {
  '530': TRACKED_ROUTES[0],
  '175': TRACKED_ROUTES[1],
  '153': TRACKED_ROUTES[2],
}

export function matchTrackedRoute(
  routeUUID?: string | null,
  routeNumber?: string | null,
  vehicleType?: string | null
): TrackedRouteId | null {
  if (routeUUID) {
    const lower = routeUUID.toLowerCase()
    const byUuid = TRACKED_ROUTES.find(r => r.knownUUID === lower)
    if (byUuid) return byUuid.id
  }
  const cleaned = (routeNumber ?? '').trim()
  if (cleaned !== '530' && cleaned !== '175' && cleaned !== '153') {
    return null
  }
  const vType = (vehicleType ?? '').toLowerCase()
  if (vType && vType !== 'bus') return null
  return cleaned
}

export interface BusVehicle {
  id: string
  route: TrackedRouteId
  routeName: string
  stateNumber: string
  latitude: number
  longitude: number
  speed: number
  course: number
  deviceTimeMs: number
}

export type StopDirection = 'toPerm' | 'fromPerm'

export interface BusStop {
  id: string
  name: string
  latitude: number
  longitude: number
  direction: StopDirection
  routes: TrackedRouteId[]
}

export interface DirectionalRoutePath {
  /** [lat, lon] pairs exactly matching RoutePaths.json */
  toPerm: [number, number][]
  fromPerm: [number, number][]
}

export interface StopArrivalEstimate {
  id: string
  bus: BusVehicle
  distanceMeters: number
  etaMinutes: number
  directionLabel: string
}

export interface WeatherInfo {
  temperatureC: number
  windKmh: number
  weatherCode: number
  descriptionRu: string
  iconKind: 'sun' | 'partly' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm'
  cityName: string
}

export type AppTab = 'map' | 'schedule' | 'settings'
export type AppThemeOption = 'auto' | 'light' | 'dark'
export type MapStyleOption = 'light' | 'dark' | 'hybrid'
export type AppIconOption =
  | 'AppIcon'
  | 'AppIconNight'
  | 'AppIconKama'
  | 'AppIconNewYearRed'
  | 'AppIconNewYearWinter'

export interface AppIconDef {
  id: AppIconOption
  title: string
  badge?: string
  src: string
}

export const APP_ICON_OPTIONS: AppIconDef[] = [
  { id: 'AppIcon', title: 'Пермский красный', src: './icons/AppIcon.png' },
  { id: 'AppIconNight', title: 'Ночная Пермь', src: './icons/AppIconNight.png' },
  { id: 'AppIconKama', title: 'Белая Пермь', src: './icons/AppIconKama.png' },
  {
    id: 'AppIconNewYearRed',
    title: 'Новогодняя Красная',
    badge: '❄️ Новый год',
    src: './icons/AppIconNewYearRed.png',
  },
  {
    id: 'AppIconNewYearWinter',
    title: 'Новогодняя Ночь',
    badge: '❄️ Новый год',
    src: './icons/AppIconNewYearWinter.png',
  },
]

export interface AppSettingsState {
  appTheme: AppThemeOption
  mapStyle: MapStyleOption
  showRouteLines: boolean
  showBusStops: boolean
  showWeatherPill: boolean
  showMapTab: boolean
  showScheduleTab: boolean
  showTabLabels: boolean
  selectedAppIcon: AppIconOption
}

export const DEFAULT_APP_SETTINGS: AppSettingsState = {
  appTheme: 'auto',
  mapStyle: 'light',
  showRouteLines: true,
  showBusStops: true,
  showWeatherPill: true,
  showMapTab: true,
  showScheduleTab: true,
  showTabLabels: true,
  selectedAppIcon: 'AppIcon',
}

export function formattedStateNumber(raw: string): string {
  return raw.trim() ? raw.trim().toUpperCase() : 'Нет госномера'
}

export function formattedUpdateAge(deviceTimeMs: number, nowMs = Date.now()): string {
  const diff = Math.max(0, Math.floor((nowMs - deviceTimeMs) / 1000))
  if (diff < 10) return 'только что'
  if (diff < 60) return `${diff} сек назад`
  if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`
  return 'более часа назад'
}

export function compassDirection(course: number): string {
  const n = ((course % 360) + 360) % 360
  if (n >= 337.5 || n < 22.5) return 'Север ↑'
  if (n < 67.5) return 'Северо-восток ↗'
  if (n < 112.5) return 'Восток →'
  if (n < 157.5) return 'Юго-восток ↘'
  if (n < 202.5) return 'Юг ↓'
  if (n < 247.5) return 'Юго-запад ↙'
  if (n < 292.5) return 'Запад ←'
  return 'Северо-запад ↖'
}

export function formattedDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} м`
  return `${(meters / 1000).toFixed(1)} км`
}

export function getPermMinutes(now = new Date()): number {
  const permMs = now.getTime() + 5 * 60 * 60 * 1000
  const d = new Date(permMs)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}

export function countdownText(minutes: number): string {
  if (minutes <= 0) return 'сейчас'
  if (minutes < 60) return `через ${minutes} мин`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m === 0 ? `через ${h} ч` : `через ${h} ч ${m} мин`
}
