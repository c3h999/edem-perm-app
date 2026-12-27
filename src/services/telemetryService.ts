import {
  matchTrackedRoute,
  ROUTE_BY_ID,
  type BusVehicle,
} from '../models/edemModels'

const ENDPOINT =
  'https://transport.permkrai.ru/ajax/request?com.rnis.grpc-proxy.action.telematics.get'

interface RawVehicle {
  DeviceCode?: string
  StateNumber?: string
  Longitude?: number
  Latitude?: number
  Speed?: number
  Course?: number
  DeviceTime?: number
  VehicleType?: string
  RouteName?: string
  RouteNumber?: string
  RouteUUID?: string
  VehicleUUID?: string
}

/**
 * 1:1 port of EdemPerm's BusTelemetryService.swift.
 * Uses Content-Type: text/plain so the browser performs a CORS Simple Request
 * (no preflight OPTIONS) directly to transport.permkrai.ru.
 */
export async function fetchLiveBuses(): Promise<BusVehicle[]> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 12000)

  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=UTF-8',
      },
      body: JSON.stringify({
        headers: {
          meta: {
            filters: {
              BoundingBox: {
                TopLeftLongitude: 55.8,
                TopLeftLatitude: 58.65,
                RightBottomLongitude: 56.9,
                RightBottomLatitude: 57.85,
              },
            },
          },
        },
        payload: {},
      }),
      signal: controller.signal,
    })

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`)
    }

    const decoded = (await res.json()) as {
      payload?: { vehicles?: RawVehicle[] }
    }
    const rawVehicles = decoded.payload?.vehicles ?? []
    const uniqueById = new Map<string, BusVehicle>()

    for (const raw of rawVehicles) {
      const lat = raw.Latitude
      const lon = raw.Longitude
      if (!lat || !lon) continue

      const route = matchTrackedRoute(
        raw.RouteUUID,
        raw.RouteNumber,
        raw.VehicleType
      )
      if (!route) continue

      const id =
        [raw.VehicleUUID, raw.DeviceCode, raw.StateNumber].find(
          v => v && v.trim() && v !== '00000000-0000-0000-0000-000000000000'
        ) ?? `${route}-${lat}-${lon}`

      const deviceTimeMs =
        raw.DeviceTime && raw.DeviceTime > 0
          ? raw.DeviceTime * 1000
          : Date.now()

      const bus: BusVehicle = {
        id,
        route,
        routeName:
          raw.RouteName && raw.RouteName.trim().length > 0
            ? raw.RouteName.trim()
            : ROUTE_BY_ID[route].title,
        stateNumber: (raw.StateNumber ?? '').trim(),
        latitude: lat,
        longitude: lon,
        speed: Math.max(0, Math.round(raw.Speed ?? 0)),
        course: Number.isFinite(raw.Course) ? Number(raw.Course) : 0,
        deviceTimeMs,
      }

      const existing = uniqueById.get(id)
      if (!existing || bus.deviceTimeMs >= existing.deviceTimeMs) {
        uniqueById.set(id, bus)
      }
    }

    return Array.from(uniqueById.values()).sort((a, b) => {
      if (a.route !== b.route) return a.route.localeCompare(b.route)
      return a.stateNumber.localeCompare(b.stateNumber)
    })
  } finally {
    window.clearTimeout(timer)
  }
}
