import maplibregl from 'maplibre-gl'
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import {
  ROUTE_BY_ID,
  type BusStop,
  type BusVehicle,
  type DirectionalRoutePath,
  type MapStyleOption,
  type TrackedRouteId,
} from '../models/edemModels'
import { getMapStyleSpec } from '../services/mapStyles'
import {
  projectOnTrack,
  samplePointOnTrack,
  shortestAngleDiff,
  type RouteTrack,
} from '../services/routePathsService'
import {
  createTopDown3DBusSVG,
  createUserPinSVG,
  renderPermBusStopCanvas,
} from './BusMarker3D'

export interface EdemMapHandle {
  zoomIn: () => void
  zoomOut: () => void
  fitBuses: (buses: BusVehicle[]) => void
  centerOn: (lat: number, lon: number, zoom?: number) => void
}

interface EdemMapProps {
  styleOption: MapStyleOption
  buses: BusVehicle[]
  stops: BusStop[]
  routePaths: Partial<Record<TrackedRouteId, DirectionalRoutePath>>
  tracks: Record<string, RouteTrack>
  visibleRoutes: TrackedRouteId[]
  isSingleRouteFiltered: boolean
  selectedBusId: string | null
  selectedStopId: string | null
  userLocation: { lat: number; lon: number } | null
  onSelectBus: (id: string) => void
  onSelectStop: (stop: BusStop) => void
  onMapTap: () => void
}

/** Exact default region center from BusMapViewModel.swift (58.22, 56.34) */
const DEFAULT_CENTER: [number, number] = [56.34, 58.22]
const DEFAULT_ZOOM = 9.75

interface SmoothedBusState {
  trackKey: string | null
  currentS: number
  targetS: number
  lastGpsS: number
  currentLat: number
  currentLon: number
  targetLat: number
  targetLon: number
  currentCourse: number
  targetCourse: number
  currentScale: number
  speedMps: number
  lastRawLat: number
  lastRawLon: number
  anchorTime: number
  signalFresh: boolean
}

interface BusMarkerDom {
  marker: maplibregl.Marker
  rootEl: HTMLDivElement
  innerEl: HTMLDivElement
  bodyRotEl: HTMLDivElement
  pillEl: HTMLSpanElement
  bus: BusVehicle
  lastMoving: boolean
  lastSelected: boolean
  lastRoute: TrackedRouteId
}

/** Exact paired colors from AppleBusMapView.swift */
function getRouteLineColors(
  route: TrackedRouteId,
  isToPerm: boolean,
  isHighlighted: boolean
): { inner: string; casing: string } {
  if (!isHighlighted) {
    // In "Все" mode, all routes are rendered in Perm Red (paired light/rich red)
    return isToPerm
      ? { inner: '#FF7A80', casing: '#9E0F17' }
      : { inner: '#E31E24', casing: '#6E090E' }
  }
  if (route === '530') {
    return isToPerm
      ? { inner: '#B9D5FF', casing: '#1D4ED8' }
      : { inner: '#1D63FF', casing: '#0B2A7A' }
  }
  if (route === '175') {
    return isToPerm
      ? { inner: '#FDBA74', casing: '#9A3412' }
      : { inner: '#F97316', casing: '#7C2D12' }
  }
  return isToPerm
    ? { inner: '#86EFAC', casing: '#166534' }
    : { inner: '#10B981', casing: '#065F46' }
}

function buildPolylinesGeoJSON(
  visibleRoutes: TrackedRouteId[],
  routePaths: Partial<Record<TrackedRouteId, DirectionalRoutePath>>,
  isHighlighted: boolean
) {
  const features: GeoJSON.Feature<GeoJSON.LineString>[] = []
  for (const route of visibleRoutes) {
    const path = routePaths[route]
    if (!path) continue
    if (path.toPerm.length >= 2) {
      const c = getRouteLineColors(route, true, isHighlighted)
      features.push({
        type: 'Feature',
        properties: { inner: c.inner, casing: c.casing },
        geometry: {
          type: 'LineString',
          coordinates: path.toPerm.map(([lat, lon]) => [lon, lat]),
        },
      })
    }
    if (path.fromPerm.length >= 2) {
      const c = getRouteLineColors(route, false, isHighlighted)
      features.push({
        type: 'Feature',
        properties: { inner: c.inner, casing: c.casing },
        geometry: {
          type: 'LineString',
          coordinates: path.fromPerm.map(([lat, lon]) => [lon, lat]),
        },
      })
    }
  }
  return { type: 'FeatureCollection' as const, features }
}

function buildStopsGeoJSON(stops: BusStop[], selectedStopId: string | null) {
  return {
    type: 'FeatureCollection' as const,
    features: stops.map(s => ({
      type: 'Feature' as const,
      properties: {
        id: s.id,
        icon: s.id === selectedStopId ? 'perm-stop-selected' : 'perm-stop-normal',
      },
      geometry: {
        type: 'Point' as const,
        coordinates: [s.longitude, s.latitude] as [number, number],
      },
    })),
  }
}

function busZoomScaleForZoom(zoom: number): number {
  if (zoom >= 13.4) return 1.0
  if (zoom <= 8.8) return 0.54
  const t = (zoom - 8.8) / (13.4 - 8.8)
  return 0.54 + 0.46 * t
}

export const EdemMap = forwardRef<EdemMapHandle, EdemMapProps>(function EdemMap(
  {
    styleOption,
    buses,
    stops,
    routePaths,
    tracks,
    visibleRoutes,
    isSingleRouteFiltered,
    selectedBusId,
    selectedStopId,
    userLocation,
    onSelectBus,
    onSelectStop,
    onMapTap,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const styleLoadedRef = useRef(false)
  const appliedStyleRef = useRef<MapStyleOption | null>(null)
  const targetZoomRef = useRef<number | null>(null)

  const markersRef = useRef<Map<string, BusMarkerDom>>(new Map())
  const smoothedRef = useRef<Map<string, SmoothedBusState>>(new Map())
  const userMarkerRef = useRef<maplibregl.Marker | null>(null)
  const stopsMapRef = useRef<Map<string, BusStop>>(new Map())

  const latestRef = useRef({
    stops,
    routePaths,
    tracks,
    visibleRoutes,
    isSingleRouteFiltered,
    selectedBusId,
    selectedStopId,
    onSelectBus,
    onSelectStop,
    onMapTap,
  })
  latestRef.current = {
    stops,
    routePaths,
    tracks,
    visibleRoutes,
    isSingleRouteFiltered,
    selectedBusId,
    selectedStopId,
    onSelectBus,
    onSelectStop,
    onMapTap,
  }

  useEffect(() => {
    const m = new Map<string, BusStop>()
    for (const s of stops) m.set(s.id, s)
    stopsMapRef.current = m
  }, [stops])

  const syncMapLayers = () => {
    const map = mapRef.current
    if (!map || !styleLoadedRef.current) return
    const {
      stops: stopList,
      routePaths: paths,
      visibleRoutes: visRoutes,
      isSingleRouteFiltered: single,
      selectedStopId: selStop,
    } = latestRef.current

    // Register 3D Perm bus stop shelter canvas icons once per style load
    if (!map.hasImage('perm-stop-normal')) {
      const normalCanvas = renderPermBusStopCanvas(false)
      const normalImg = normalCanvas
        .getContext('2d')!
        .getImageData(0, 0, normalCanvas.width, normalCanvas.height)
      map.addImage('perm-stop-normal', normalImg, { pixelRatio: 3 })
    }
    if (!map.hasImage('perm-stop-selected')) {
      const selCanvas = renderPermBusStopCanvas(true)
      const selImg = selCanvas
        .getContext('2d')!
        .getImageData(0, 0, selCanvas.width, selCanvas.height)
      map.addImage('perm-stop-selected', selImg, { pixelRatio: 3 })
    }

    const lineGeo = buildPolylinesGeoJSON(visRoutes, paths, single)
    const stopGeo = buildStopsGeoJSON(stopList, selStop)

    const innerW = single ? 4.2 : 3.2
    const casingW = innerW + 2.6
    const offsetPx = single ? 3.2 : 2.5
    const opacity = single ? 0.96 : 0.88

    const routeSrc = map.getSource('edem-route-lines') as maplibregl.GeoJSONSource | undefined
    if (routeSrc) {
      routeSrc.setData(lineGeo)
      if (map.getLayer('edem-route-casing')) {
        map.setPaintProperty('edem-route-casing', 'line-width', casingW)
        map.setPaintProperty('edem-route-casing', 'line-offset', offsetPx)
        map.setPaintProperty('edem-route-casing', 'line-opacity', opacity)
      }
      if (map.getLayer('edem-route-inner')) {
        map.setPaintProperty('edem-route-inner', 'line-width', innerW)
        map.setPaintProperty('edem-route-inner', 'line-offset', offsetPx)
        map.setPaintProperty('edem-route-inner', 'line-opacity', opacity)
      }
    } else {
      map.addSource('edem-route-lines', { type: 'geojson', data: lineGeo })
      map.addLayer({
        id: 'edem-route-casing',
        type: 'line',
        source: 'edem-route-lines',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'casing'],
          'line-width': casingW,
          'line-offset': offsetPx,
          'line-opacity': opacity,
        },
      })
      map.addLayer({
        id: 'edem-route-inner',
        type: 'line',
        source: 'edem-route-lines',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'inner'],
          'line-width': innerW,
          'line-offset': offsetPx,
          'line-opacity': opacity,
        },
      })
    }

    const stopSrc = map.getSource('edem-bus-stops') as maplibregl.GeoJSONSource | undefined
    if (stopSrc) {
      stopSrc.setData(stopGeo)
    } else {
      map.addSource('edem-bus-stops', { type: 'geojson', data: stopGeo })
      map.addLayer({
        id: 'edem-bus-stops-layer',
        type: 'symbol',
        source: 'edem-bus-stops',
        minzoom: 9.2,
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-allow-overlap': false,
          'icon-ignore-placement': false,
          'icon-offset': [0, -4],
          'icon-padding': 2,
        },
      })

      map.on('click', 'edem-bus-stops-layer', e => {
        const id = e.features?.[0]?.properties?.id
        if (typeof id === 'string') {
          const stop = stopsMapRef.current.get(id)
          if (stop) {
            e.originalEvent?.stopPropagation()
            latestRef.current.onSelectStop(stop)
          }
        }
      })

      map.on('mouseenter', 'edem-bus-stops-layer', () => {
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', 'edem-bus-stops-layer', () => {
        map.getCanvas().style.cursor = ''
      })
    }
  }

  useImperativeHandle(ref, () => ({
    zoomIn() {
      const map = mapRef.current
      if (!map) return
      const base = targetZoomRef.current ?? map.getZoom()
      const next = Math.min(base + 1.15, 17.5)
      targetZoomRef.current = next
      map.easeTo({ zoom: next, duration: 240 })
    },
    zoomOut() {
      const map = mapRef.current
      if (!map) return
      const base = targetZoomRef.current ?? map.getZoom()
      const next = Math.max(base - 1.15, 7.5)
      targetZoomRef.current = next
      map.easeTo({ zoom: next, duration: 240 })
    },
    fitBuses(targetBuses: BusVehicle[]) {
      const map = mapRef.current
      if (!map) return
      targetZoomRef.current = null
      if (targetBuses.length === 0) {
        map.flyTo({ center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM, duration: 550 })
        return
      }
      if (targetBuses.length === 1) {
        const b = targetBuses[0]
        map.flyTo({ center: [b.longitude, b.latitude], zoom: 13, duration: 550 })
        return
      }
      const bounds = new maplibregl.LngLatBounds()
      for (const b of targetBuses) bounds.extend([b.longitude, b.latitude])
      map.fitBounds(bounds, {
        padding: { top: 120, bottom: 130, left: 40, right: 72 },
        maxZoom: 13.5,
        duration: 580,
      })
    },
    centerOn(lat: number, lon: number, zoom = 14.2) {
      targetZoomRef.current = null
      mapRef.current?.flyTo({ center: [lon, lat], zoom, duration: 520 })
    },
  }))

  // Initialize MapLibre + 120Hz track-snapped dead-reckoning animation loop
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    let disposed = false

    const initMap = async () => {
      const initialStyle = await getMapStyleSpec(styleOption)
      if (disposed || !containerRef.current) return

      appliedStyleRef.current = styleOption
      const map = new maplibregl.Map({
        container: containerRef.current,
        style: initialStyle,
        center: DEFAULT_CENTER,
        zoom: DEFAULT_ZOOM,
        pitchWithRotate: false,
        attributionControl: false,
      })
      mapRef.current = map

      map.on('style.load', () => {
        styleLoadedRef.current = true
        syncMapLayers()
      })

      map.on('dragstart', () => {
        targetZoomRef.current = null
      })
      map.on('zoomend', () => {
        targetZoomRef.current = null
      })

      map.on('click', e => {
        const hitStops = map.getLayer('edem-bus-stops-layer')
          ? map.queryRenderedFeatures(e.point, { layers: ['edem-bus-stops-layer'] })
          : []
        if (hitStops.length === 0) {
          latestRef.current.onMapTap()
        }
      })

      // 60/120fps bus motion loop (exact port of AppleBusMapView.Coordinator.handleFrame)
      let rafId = 0
      let lastFrame = performance.now()
      const earthRadius = 6371000

      const frame = (nowMs: number) => {
        if (disposed) return
        const dt = Math.min(Math.max((nowMs - lastFrame) / 1000, 0.001), 0.1)
        lastFrame = nowMs

        const posAlpha = 1 - Math.exp(-dt * 2.4)
        const courseAlpha = 1 - Math.exp(-dt * 3.6)
        const mapHeading = map.getBearing()
        const zoomScale = busZoomScaleForZoom(map.getZoom())
        const { tracks: trackMap, selectedBusId: selId, isSingleRouteFiltered: single } =
          latestRef.current

        smoothedRef.current.forEach((state, id) => {
          const dom = markersRef.current.get(id)
          if (!dom) return

          const elapsedSec = (nowMs - state.anchorTime) / 1000
          let lat = state.currentLat
          let lon = state.currentLon

          if (state.trackKey && trackMap[state.trackKey]) {
            const track = trackMap[state.trackKey]
            // Gentle decaying dead-reckoning capped within 110m of last real GPS fix
            if (state.signalFresh && state.speedMps > 0.9 && elapsedSec < 9) {
              const decay = Math.max(0, 1 - elapsedSec / 9)
              const maxProjectedS = state.lastGpsS + 110
              const nextS = state.targetS + state.speedMps * decay * 0.85 * dt
              state.targetS = Math.min(nextS, maxProjectedS, track.length)
            }
            state.currentS += (state.targetS - state.currentS) * posAlpha
            state.currentS = Math.min(Math.max(state.currentS, 0), track.length)

            const sample = samplePointOnTrack(state.currentS, track)
            state.targetCourse = sample.bearing
            const delta =
              (((state.targetCourse - state.currentCourse + 540) % 360) + 360) % 360 - 180
            state.currentCourse = (state.currentCourse + delta * courseAlpha + 360) % 360
            lat = sample.lat
            lon = sample.lon
            state.currentLat = lat
            state.currentLon = lon
          } else {
            if (state.signalFresh && state.speedMps > 0.9 && elapsedSec < 9) {
              const decay = Math.max(0, 1 - elapsedSec / 9)
              const dist = state.speedMps * decay * 0.85 * dt
              const rad = (state.targetCourse * Math.PI) / 180
              const latRad = (state.targetLat * Math.PI) / 180
              state.targetLat += ((dist * Math.cos(rad)) / earthRadius) * (180 / Math.PI)
              state.targetLon +=
                ((dist * Math.sin(rad)) / (earthRadius * Math.max(Math.cos(latRad), 0.1))) *
                (180 / Math.PI)
            }
            state.currentLat += (state.targetLat - state.currentLat) * posAlpha
            state.currentLon += (state.targetLon - state.currentLon) * posAlpha
            const delta =
              (((state.targetCourse - state.currentCourse + 540) % 360) + 360) % 360 - 180
            state.currentCourse = (state.currentCourse + delta * courseAlpha + 360) % 360
            lat = state.currentLat
            lon = state.currentLon
          }

          dom.marker.setLngLat([lon, lat])

          const relCourse = state.currentCourse - mapHeading
          const isSelected = id === selId
          const laneOffset = state.trackKey ? (single ? 3.2 : 2.5) : 0
          const phi = (relCourse * Math.PI) / 180
          const ox = Math.cos(phi) * laneOffset
          const oy = Math.sin(phi) * laneOffset
          const targetScale = isSelected ? Math.max(zoomScale, 0.86) * 1.12 : zoomScale
          state.currentScale += (targetScale - state.currentScale) * Math.min(1, dt * 14)

          dom.innerEl.style.transform = `translate3d(${ox.toFixed(2)}px, ${oy.toFixed(2)}px, 0) scale(${state.currentScale.toFixed(3)})`
          dom.bodyRotEl.style.transform = `rotate(${relCourse.toFixed(2)}deg)`
        })

        rafId = requestAnimationFrame(frame)
      }

      rafId = requestAnimationFrame(frame)
      ;(map as unknown as { __edemCleanup?: () => void }).__edemCleanup = () => {
        cancelAnimationFrame(rafId)
      }
    }

    initMap()

    return () => {
      disposed = true
      const map = mapRef.current
      if (map) {
        ;(map as unknown as { __edemCleanup?: () => void }).__edemCleanup?.()
        markersRef.current.forEach(m => m.marker.remove())
        markersRef.current.clear()
        smoothedRef.current.clear()
        userMarkerRef.current?.remove()
        userMarkerRef.current = null
        map.remove()
        mapRef.current = null
        styleLoadedRef.current = false
      }
    }
  }, [])

  // Handle Map Style switching (light / dark / hybrid)
  useEffect(() => {
    const map = mapRef.current
    if (!map || appliedStyleRef.current === styleOption) return
    let cancelled = false
    appliedStyleRef.current = styleOption
    getMapStyleSpec(styleOption).then(spec => {
      if (cancelled || !mapRef.current) return
      styleLoadedRef.current = false
      mapRef.current.setStyle(spec)
    })
    return () => {
      cancelled = true
    }
  }, [styleOption])

  // Sync routes & stops GeoJSON layers
  useEffect(() => {
    syncMapLayers()
  }, [visibleRoutes, routePaths, stops, isSingleRouteFiltered, selectedStopId])

  // Sync Bus Targets with Track Snapping (1:1 port of syncBusTargets)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const snapBus = (
      bus: BusVehicle,
      prevKey: string | null
    ): { key: string; s: number; bearing: number } | null => {
      const keys = [`${bus.route}-toPerm`, `${bus.route}-fromPerm`]
      const candidates: Array<{
        key: string
        s: number
        dist: number
        bearing: number
        angleDiff: number
      }> = []

      for (const key of keys) {
        const track = tracks[key]
        if (!track) continue
        const proj = projectOnTrack(bus.latitude, bus.longitude, track)
        if (!proj || proj.dist > 120) continue
        candidates.push({
          key,
          s: proj.s,
          dist: proj.dist,
          bearing: proj.bearing,
          angleDiff: shortestAngleDiff(bus.course, proj.bearing),
        })
      }
      if (candidates.length === 0) return null

      if (bus.speed < 3 && prevKey) {
        const prev = candidates.find(c => c.key === prevKey)
        if (prev) return { key: prev.key, s: prev.s, bearing: prev.bearing }
      }

      if (prevKey) {
        const prev = candidates.find(c => c.key === prevKey && c.angleDiff < 130)
        if (prev) {
          const better = candidates.find(
            c => c.key !== prevKey && c.angleDiff < 60 && prev.angleDiff > 100
          )
          if (better) return { key: better.key, s: better.s, bearing: better.bearing }
          return { key: prev.key, s: prev.s, bearing: prev.bearing }
        }
      }

      const aligned = candidates.filter(c => c.angleDiff < 100)
      const pool = aligned.length > 0 ? aligned : candidates
      pool.sort((a, b) => a.dist - b.dist)
      return { key: pool[0].key, s: pool[0].s, bearing: pool[0].bearing }
    }

    const incomingIds = new Set(buses.map(b => b.id))
    const nowPerf = performance.now()
    const nowWall = Date.now()

    markersRef.current.forEach((dom, id) => {
      if (!incomingIds.has(id)) {
        dom.marker.remove()
        markersRef.current.delete(id)
        smoothedRef.current.delete(id)
      }
    })

    for (const bus of buses) {
      const fresh = nowWall - bus.deviceTimeMs < 75_000
      const speedMps = bus.speed / 3.6
      const isMoving = bus.speed > 2
      const isSelected = bus.id === selectedBusId
      const existingDom = markersRef.current.get(bus.id)
      const existingState = smoothedRef.current.get(bus.id)

      if (existingDom && existingState) {
        existingDom.bus = bus
        existingDom.rootEl.style.zIndex = isSelected ? '20' : '6'

        if (existingDom.lastMoving !== isMoving) {
          existingDom.lastMoving = isMoving
          existingDom.bodyRotEl.innerHTML = createTopDown3DBusSVG(isMoving)
        }
        if (existingDom.lastRoute !== bus.route) {
          existingDom.lastRoute = bus.route
          existingDom.pillEl.textContent = bus.route
          existingDom.pillEl.style.background = ROUTE_BY_ID[bus.route].color
        }
        existingDom.lastSelected = isSelected

        const moved =
          Math.abs(existingState.lastRawLat - bus.latitude) > 1e-6 ||
          Math.abs(existingState.lastRawLon - bus.longitude) > 1e-6
        const snap = snapBus(bus, existingState.trackKey)

        if (snap) {
          const keyChanged = existingState.trackKey !== snap.key
          if (keyChanged) {
            existingState.trackKey = snap.key
            existingState.currentS = snap.s
            existingState.targetS = snap.s
            existingState.lastGpsS = snap.s
            existingState.currentCourse = snap.bearing
            existingState.targetCourse = snap.bearing
          } else if (moved) {
            existingState.lastGpsS = snap.s
            if (Math.abs(snap.s - existingState.currentS) > 2000) {
              existingState.currentS = snap.s
              existingState.targetS = snap.s
              existingState.currentCourse = snap.bearing
            } else if (snap.s < existingState.currentS && existingState.currentS - snap.s < 140 && speedMps > 1) {
              // Dead-reckoning was slightly ahead of a delayed GPS ping — hold smoothly instead of reversing!
              existingState.targetS = existingState.currentS
            } else {
              existingState.targetS = snap.s
            }
            existingState.lastRawLat = bus.latitude
            existingState.lastRawLon = bus.longitude
            existingState.anchorTime = nowPerf
            existingState.targetLat = bus.latitude
            existingState.targetLon = bus.longitude
          }
          // When moved === false (same unchanged GPS packet), do NOT yank targetS backwards!
        } else {
          existingState.trackKey = null
          if (moved) {
            const dLat = (bus.latitude - existingState.currentLat) * 111132
            const dLon = (bus.longitude - existingState.currentLon) * 58000
            if (Math.hypot(dLat, dLon) > 1500) {
              existingState.currentLat = bus.latitude
              existingState.currentLon = bus.longitude
              existingState.currentCourse = bus.course
            }
            existingState.targetLat = bus.latitude
            existingState.targetLon = bus.longitude
            existingState.lastRawLat = bus.latitude
            existingState.lastRawLon = bus.longitude
            existingState.anchorTime = nowPerf
          }
          existingState.targetCourse = bus.course
        }

        existingState.speedMps = speedMps
        existingState.signalFresh = fresh
      } else {
        const snap = snapBus(bus, null)
        let initLat = bus.latitude
        let initLon = bus.longitude
        let initCourse = bus.course
        let initS = 0

        if (snap && tracks[snap.key]) {
          const pt = samplePointOnTrack(snap.s, tracks[snap.key])
          initLat = pt.lat
          initLon = pt.lon
          initCourse = snap.bearing
          initS = snap.s
        }

        const rootEl = document.createElement('div')
        rootEl.className = 'bus3d-marker-root'
        rootEl.style.zIndex = isSelected ? '20' : '6'

        const innerEl = document.createElement('div')
        innerEl.className = 'bus3d-inner'

        const bodyRotEl = document.createElement('div')
        bodyRotEl.className = 'bus3d-body-rot'
        bodyRotEl.innerHTML = createTopDown3DBusSVG(isMoving)
        bodyRotEl.style.transform = `rotate(${initCourse.toFixed(1)}deg)`

        const pillEl = document.createElement('span')
        pillEl.className = 'bus3d-route-pill'
        pillEl.textContent = bus.route
        pillEl.style.background = ROUTE_BY_ID[bus.route].color

        innerEl.appendChild(bodyRotEl)
        innerEl.appendChild(pillEl)
        rootEl.appendChild(innerEl)

        rootEl.addEventListener('click', ev => {
          ev.stopPropagation()
          latestRef.current.onSelectBus(bus.id)
        })

        const marker = new maplibregl.Marker({
          element: rootEl,
          anchor: 'center',
          subpixelPositioning: true,
        })
          .setLngLat([initLon, initLat])
          .addTo(map)

        markersRef.current.set(bus.id, {
          marker,
          rootEl,
          innerEl,
          bodyRotEl,
          pillEl,
          bus,
          lastMoving: isMoving,
          lastSelected: isSelected,
          lastRoute: bus.route,
        })

        smoothedRef.current.set(bus.id, {
          trackKey: snap?.key ?? null,
          currentS: initS,
          targetS: initS,
          lastGpsS: initS,
          currentLat: initLat,
          currentLon: initLon,
          targetLat: bus.latitude,
          targetLon: bus.longitude,
          currentCourse: initCourse,
          targetCourse: initCourse,
          currentScale: busZoomScaleForZoom(map.getZoom()),
          speedMps,
          lastRawLat: bus.latitude,
          lastRawLon: bus.longitude,
          anchorTime: nowPerf,
          signalFresh: fresh,
        })
      }
    }
  }, [buses, tracks, selectedBusId])

  // Render Perm-red teardrop User Location pin (MinimalUserPersonView 1:1)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!userLocation) {
      userMarkerRef.current?.remove()
      userMarkerRef.current = null
      return
    }
    if (!userMarkerRef.current) {
      const el = document.createElement('div')
      el.className = 'user-pin-root'
      el.innerHTML = `<div class="user-pin-pulse"></div>${createUserPinSVG()}`
      userMarkerRef.current = new maplibregl.Marker({
        element: el,
        anchor: 'bottom',
        offset: [0, 3],
        subpixelPositioning: true,
      })
        .setLngLat([userLocation.lon, userLocation.lat])
        .addTo(map)
    } else {
      userMarkerRef.current.setLngLat([userLocation.lon, userLocation.lat])
    }
  }, [userLocation])

  return <div ref={containerRef} className="map-canvas-wrap" />
})
