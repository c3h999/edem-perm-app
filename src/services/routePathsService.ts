import type {
  BusStop,
  BusVehicle,
  DirectionalRoutePath,
  StopArrivalEstimate,
  StopDirection,
  TrackedRouteId,
} from '../models/edemModels'

interface RawBundle {
  routes: Record<
    string,
    {
      toPerm: [number, number][]
      fromPerm: [number, number][]
    }
  >
  stops: Array<{
    id: string
    name: string
    latitude: number
    longitude: number
    direction?: string
    routes: string[]
  }>
}

export interface RoutePathsBundle {
  routes: Partial<Record<TrackedRouteId, DirectionalRoutePath>>
  stops: BusStop[]
}

export interface RouteTrack {
  /** [lat, lon] pairs */
  coords: [number, number][]
  cum: number[]
  length: number
}

export function buildRouteTrack(coords: [number, number][]): RouteTrack {
  const cum: number[] = [0]
  let total = 0
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i]
    const b = coords[i + 1]
    const midLat = (a[0] + b[0]) * 0.5
    const mLat = 111132
    const mLon = 111320 * Math.max(Math.cos((midLat * Math.PI) / 180), 0.1)
    const dy = (b[0] - a[0]) * mLat
    const dx = (b[1] - a[1]) * mLon
    total += Math.hypot(dx, dy)
    cum.push(total)
  }
  return { coords, cum, length: total }
}

export function shortestAngleDiff(a: number, b: number): number {
  const d = Math.abs((a - b) % 360)
  return d > 180 ? 360 - d : d
}

export function projectOnTrack(
  lat: number,
  lon: number,
  track: RouteTrack
): { s: number; dist: number; bearing: number } | null {
  if (track.coords.length < 2) return null
  const cosLat = Math.max(Math.cos((lat * Math.PI) / 180), 0.1)
  const mLat = 111132
  const mLon = 111320 * cosLat

  let bestDistSq = Number.POSITIVE_INFINITY
  let bestS = 0
  let bestBearing = 0

  for (let i = 0; i < track.coords.length - 1; i++) {
    const a = track.coords[i]
    const b = track.coords[i + 1]
    const ax = (a[1] - lon) * mLon
    const ay = (a[0] - lat) * mLat
    const bx = (b[1] - lon) * mLon
    const by = (b[0] - lat) * mLat
    const dx = bx - ax
    const dy = by - ay
    const segLenSq = dx * dx + dy * dy
    const t =
      segLenSq > 1e-9
        ? Math.min(Math.max(-(ax * dx + ay * dy) / segLenSq, 0), 1)
        : 0
    const px = ax + t * dx
    const py = ay + t * dy
    const distSq = px * px + py * py
    if (distSq < bestDistSq) {
      bestDistSq = distSq
      bestS = track.cum[i] + t * (track.cum[i + 1] - track.cum[i])
      if (segLenSq > 1e-9) {
        bestBearing = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
      }
    }
  }

  return { s: bestS, dist: Math.sqrt(bestDistSq), bearing: bestBearing }
}

function interpolateTrackCoords(s: number, track: RouteTrack): [number, number] {
  const clamped = Math.min(Math.max(s, 0), track.length)
  let lo = 0
  let hi = track.cum.length - 2
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (track.cum[mid] <= clamped) lo = mid
    else hi = mid - 1
  }
  const segStart = track.cum[lo]
  const segEnd = track.cum[lo + 1]
  const segLen = segEnd - segStart
  const frac =
    segLen > 1e-6 ? Math.min(Math.max((clamped - segStart) / segLen, 0), 1) : 0
  const a = track.coords[lo]
  const b = track.coords[lo + 1]
  return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac]
}

export function samplePointOnTrack(
  s: number,
  track: RouteTrack
): { lat: number; lon: number; bearing: number } {
  if (track.coords.length < 2) {
    const pt = track.coords[0] ?? [58.22, 56.34]
    return { lat: pt[0], lon: pt[1], bearing: 0 }
  }
  const [lat, lon] = interpolateTrackCoords(s, track)
  // Smooth road tangent over a 24m chord so curves steer like silk with zero vertex jitter
  const [pLat, pLon] = interpolateTrackCoords(s - 10, track)
  const [nLat, nLon] = interpolateTrackCoords(s + 14, track)

  const mLat = 111132
  const mLon = 111320 * Math.max(Math.cos((lat * Math.PI) / 180), 0.1)
  const dx = (nLon - pLon) * mLon
  const dy = (nLat - pLat) * mLat
  const bearing = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
  return { lat, lon, bearing }
}

export async function loadRoutePathsBundle(): Promise<RoutePathsBundle> {
  const res = await fetch('./data/polazna-routes.json')
  if (!res.ok) throw new Error('Failed to load RoutePaths.json')
  const raw = (await res.json()) as RawBundle

  const routes: Partial<Record<TrackedRouteId, DirectionalRoutePath>> = {}
  for (const key of ['530', '175', '153'] as TrackedRouteId[]) {
    const dir = raw.routes[key]
    if (!dir) continue
    routes[key] = {
      toPerm: dir.toPerm.filter(p => p.length === 2),
      fromPerm: dir.fromPerm.filter(p => p.length === 2),
    }
  }

  const stops: BusStop[] = raw.stops.map(s => ({
    id: s.id,
    name: s.name,
    latitude: s.latitude,
    longitude: s.longitude,
    direction: (s.direction === 'fromPerm' ? 'fromPerm' : 'toPerm') as StopDirection,
    routes: s.routes.filter(
      (r): r is TrackedRouteId => r === '530' || r === '175' || r === '153'
    ),
  }))

  return { routes, stops }
}

/**
 * 1:1 port of RoutePathsLoader.arrivalEstimates(for:buses:)
 */
export function computeStopArrivalEstimates(
  stop: BusStop,
  buses: BusVehicle[],
  tracks: Record<string, RouteTrack>
): StopArrivalEstimate[] {
  const results: StopArrivalEstimate[] = []
  const nowMs = Date.now()

  for (const bus of buses) {
    if (!stop.routes.includes(bus.route)) continue
    if (nowMs - bus.deviceTimeMs >= 300_000) continue

    const targetKey = `${bus.route}-${stop.direction}`
    const oppKey = `${bus.route}-${stop.direction === 'toPerm' ? 'fromPerm' : 'toPerm'}`
    const targetTrack = tracks[targetKey]
    const oppTrack = tracks[oppKey]
    if (!targetTrack) continue

    const stopProj = projectOnTrack(stop.latitude, stop.longitude, targetTrack)
    const busProj = projectOnTrack(bus.latitude, bus.longitude, targetTrack)
    if (!stopProj || !busProj) continue

    if (busProj.dist >= 250) continue

    const angleDiff = shortestAngleDiff(bus.course, busProj.bearing)
    if (bus.speed >= 3) {
      if (angleDiff >= 65) continue
    } else {
      if (oppTrack) {
        const oppProj = projectOnTrack(bus.latitude, bus.longitude, oppTrack)
        if (oppProj) {
          const oppAngle = shortestAngleDiff(bus.course, oppProj.bearing)
          if (oppProj.dist + 8 < busProj.dist && oppAngle < 65) continue
        }
      }
      if (bus.course > 0 && angleDiff > 105) continue
    }

    if (busProj.s > stopProj.s + 60) continue

    const remaining = Math.max(0, stopProj.s - busProj.s)
    const effectiveSpeedKmh = Math.max(bus.speed, 34)
    const etaMinutes = Math.max(
      1,
      Math.round(remaining / ((effectiveSpeedKmh * 1000) / 60))
    )

    const directionLabel =
      stop.direction === 'toPerm'
        ? 'в Пермь'
        : bus.route === '530'
        ? 'в Добрянку'
        : bus.route === '153'
        ? 'в Дивью'
        : 'в Полазну'

    results.push({
      id: bus.id,
      bus,
      distanceMeters: remaining,
      etaMinutes,
      directionLabel,
    })
  }

  return results.sort((a, b) => a.etaMinutes - b.etaMinutes)
}
