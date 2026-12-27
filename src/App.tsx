import {
  Clock,
  Map as MapIcon,
  Maximize2,
  Minus,
  Navigation,
  Plus,
  RefreshCw,
  Settings,
  WifiOff,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BusDetailCard, StopDetailCard } from './components/DetailCards'
import { EdemMap, type EdemMapHandle } from './components/EdemMap'
import { LiquidGlassPillBar, RollingNumber } from './components/MotionPrimitives'
import { ScheduleView } from './components/ScheduleView'
import { SettingsView } from './components/SettingsView'
import { WeatherIcon } from './components/WeatherIcon'
import {
  DEFAULT_APP_SETTINGS,
  PERM_RED,
  ROUTE_BY_ID,
  TRACKED_ROUTES,
  type AppSettingsState,
  type AppTab,
  type AppThemeOption,
  type BusStop,
  type BusVehicle,
  type DirectionalRoutePath,
  type TrackedRouteId,
  type WeatherInfo,
} from './models/edemModels'
import {
  buildRouteTrack,
  computeStopArrivalEstimates,
  loadRoutePathsBundle,
  type RouteTrack,
} from './services/routePathsService'
import { trackAppOpen, trackRouteSelect } from './services/analyticsService'
import {
  getTelegram,
  hapticSoft,
  initTelegram,
  readStorage,
  syncTelegramChrome,
  writeStorage,
} from './services/telegram'
import { fetchLiveBuses } from './services/telemetryService'
import { fetchPermWeather, formatWeatherTemp } from './services/weatherService'

const SETTINGS_KEY = 'edemperm_v1_settings'
const FILTER_KEY = 'edemperm_v1_active_filter'

type RouteFilter = 'all' | TrackedRouteId

function resolveIsDark(opt: AppThemeOption): boolean {
  if (opt === 'dark') return true
  if (opt === 'light') return false
  const tgScheme = getTelegram()?.colorScheme
  if (tgScheme === 'dark' || tgScheme === 'light') return tgScheme === 'dark'
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

export function App() {
  const mapRef = useRef<EdemMapHandle | null>(null)

  const [settings, setSettings] = useState<AppSettingsState>(() =>
    readStorage(SETTINGS_KEY, DEFAULT_APP_SETTINGS)
  )
  const [selectedTab, setSelectedTab] = useState<AppTab>('map')
  const [activeFilter, setActiveFilter] = useState<RouteFilter>(() => {
    try {
      const saved = localStorage.getItem(FILTER_KEY)
      if (saved === '530' || saved === '175' || saved === '153') return saved
    } catch {
      // noop
    }
    return 'all'
  })

  const [routePaths, setRoutePaths] = useState<
    Partial<Record<TrackedRouteId, DirectionalRoutePath>>
  >({})
  const [allStops, setAllStops] = useState<BusStop[]>([])
  const [allBuses, setAllBuses] = useState<BusVehicle[]>([])
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [selectedBusId, setSelectedBusId] = useState<string | null>(null)
  const [selectedStop, setSelectedStop] = useState<BusStop | null>(null)
  const [weather, setWeather] = useState<WeatherInfo | null>(null)
  const [showWeatherDetails, setShowWeatherDetails] = useState(false)
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(
    null
  )

  // Button micro-animation counters (1:1 ContentView.swift)
  const [refreshSpinAngle, setRefreshSpinAngle] = useState(0)
  const [fitBounceKey, setFitBounceKey] = useState(0)
  const [locateBounceKey, setLocateBounceKey] = useState(0)
  const [tabBounceKey, setTabBounceKey] = useState(0)

  const updateSettings = useCallback((patch: Partial<AppSettingsState>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch }
      writeStorage(SETTINGS_KEY, next)
      return next
    })
  }, [])

  // Theme & Telegram Mini App sync
  useEffect(() => {
    const sync = () => {
      const dark = resolveIsDark(settings.appTheme)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      syncTelegramChrome(dark)
    }
    sync()
    initTelegram(resolveIsDark(settings.appTheme))

    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    mq?.addEventListener?.('change', sync)
    const tg = getTelegram()
    tg?.onEvent?.('themeChanged', sync)
    return () => {
      mq?.removeEventListener?.('change', sync)
      tg?.offEvent?.('themeChanged', sync)
    }
  }, [settings.appTheme])

  // Persist route filter
  useEffect(() => {
    try {
      localStorage.setItem(FILTER_KEY, activeFilter)
    } catch {
      // noop
    }
  }, [activeFilter])

  // Visible tabs matching SettingsView toggles (1:1 ContentView.swift)
  const visibleTabs = useMemo<AppTab[]>(() => {
    const list: AppTab[] = []
    if (settings.showMapTab) list.push('map')
    if (settings.showScheduleTab) list.push('schedule')
    list.push('settings')
    return list
  }, [settings.showMapTab, settings.showScheduleTab])

  useEffect(() => {
    if (!visibleTabs.includes(selectedTab) && visibleTabs.length > 0) {
      setSelectedTab(visibleTabs[0])
    }
  }, [visibleTabs, selectedTab])

  // Telegram BackButton dismisses open Bus/Stop detail card
  useEffect(() => {
    const bb = getTelegram()?.BackButton
    if (!bb) return
    const hasCard = Boolean(selectedBusId || selectedStop)
    if (!hasCard) {
      bb.hide()
      return
    }
    const handler = () => {
      setSelectedBusId(null)
      setSelectedStop(null)
    }
    bb.show()
    bb.onClick(handler)
    return () => {
      bb.offClick(handler)
    }
  }, [selectedBusId, selectedStop])

  // Load bundled RoutePaths.json + weather + record visit
  useEffect(() => {
    trackAppOpen(activeFilter)

    loadRoutePathsBundle()
      .then(bundle => {
        setRoutePaths(bundle.routes)
        setAllStops(bundle.stops)
      })
      .catch(err => console.warn('Failed to load RoutePaths:', err))

    fetchPermWeather().then(setWeather)
    const weatherTimer = window.setInterval(() => {
      fetchPermWeather().then(setWeather)
    }, 15 * 60 * 1000)
    return () => window.clearInterval(weatherTimer)
  }, [])

  // Precompute route tracks for 120Hz snapping & stop ETA projection
  const tracks = useMemo<Record<string, RouteTrack>>(() => {
    const map: Record<string, RouteTrack> = {}
    for (const r of TRACKED_ROUTES) {
      const p = routePaths[r.id]
      if (!p) continue
      if (p.toPerm.length >= 2) map[`${r.id}-toPerm`] = buildRouteTrack(p.toPerm)
      if (p.fromPerm.length >= 2) map[`${r.id}-fromPerm`] = buildRouteTrack(p.fromPerm)
    }
    return map
  }, [routePaths])

  // Live GLONASS polling every 4 seconds (1:1 BusMapViewModel.swift)
  const refreshBuses = useCallback(async () => {
    try {
      const fetched = await fetchLiveBuses()
      setAllBuses(fetched)
      setErrorMessage(null)
      setSelectedBusId(prev =>
        prev && !fetched.some(b => b.id === prev) ? null : prev
      )
    } catch {
      setErrorMessage('Нет связи с порталом транспорта')
    }
  }, [])

  useEffect(() => {
    refreshBuses()
    const id = window.setInterval(() => {
      if (!document.hidden) refreshBuses()
    }, 4000)
    const onVis = () => {
      if (!document.hidden) {
        refreshBuses()
        fetchPermWeather().then(setWeather)
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [refreshBuses])

  const filteredBuses = useMemo(() => {
    if (activeFilter === 'all') return allBuses
    return allBuses.filter(b => b.route === activeFilter)
  }, [allBuses, activeFilter])

  const visibleRoutesForLines = useMemo<TrackedRouteId[]>(() => {
    if (!settings.showRouteLines) return []
    if (activeFilter !== 'all') return [activeFilter]
    return ['530', '175', '153']
  }, [settings.showRouteLines, activeFilter])

  const visibleStops = useMemo<BusStop[]>(() => {
    if (!settings.showBusStops) return []
    if (activeFilter === 'all') return allStops
    return allStops.filter(s => s.routes.includes(activeFilter))
  }, [settings.showBusStops, allStops, activeFilter])

  const selectedBus = useMemo(
    () => (selectedBusId ? allBuses.find(b => b.id === selectedBusId) ?? null : null),
    [selectedBusId, allBuses]
  )

  const stopEstimates = useMemo(() => {
    if (!selectedStop) return []
    return computeStopArrivalEstimates(selectedStop, allBuses, tracks)
  }, [selectedStop, allBuses, tracks])

  const countFor = (filter: RouteFilter) => {
    if (filter === 'all') return allBuses.length
    return allBuses.filter(b => b.route === filter).length
  }

  const handleFilterChange = (next: RouteFilter) => {
    setActiveFilter(next)
    setSelectedBusId(null)
    setSelectedStop(null)
    trackRouteSelect(next)
  }

  const handleFilterSelectFit = (next: RouteFilter) => {
    const target = next === 'all' ? allBuses : allBuses.filter(b => b.route === next)
    if (target.length > 0) {
      mapRef.current?.fitBuses(target)
    }
  }

  const handleLocate = () => {
    hapticSoft()
    setLocateBounceKey(k => k + 1)
    if (userLocation) {
      mapRef.current?.centerOn(userLocation.lat, userLocation.lon, 14.2)
    }
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      pos => {
        const loc = { lat: pos.coords.latitude, lon: pos.coords.longitude }
        setUserLocation(loc)
        mapRef.current?.centerOn(loc.lat, loc.lon, 14.2)
      },
      () => {
        // user declined geolocation
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  const hasDetailCard = Boolean(selectedBus || selectedStop)

  const tabMeta: Record<AppTab, { title: string }> = {
    map: { title: 'Карта' },
    schedule: { title: 'Расписание' },
    settings: { title: 'Настройки' },
  }

  return (
    <div className="app-shell">
      {/* MAP TAB — always mounted so camera never resets */}
      <div className={`tab-layer ${selectedTab === 'map' ? '' : 'hidden'}`}>
        <EdemMap
          ref={mapRef}
          styleOption={settings.mapStyle}
          buses={filteredBuses}
          stops={visibleStops}
          routePaths={routePaths}
          tracks={tracks}
          visibleRoutes={visibleRoutesForLines}
          isSingleRouteFiltered={activeFilter !== 'all'}
          selectedBusId={selectedBusId}
          selectedStopId={selectedStop?.id ?? null}
          userLocation={userLocation}
          onSelectBus={id => {
            hapticSoft()
            setSelectedStop(null)
            setSelectedBusId(id)
          }}
          onSelectStop={stop => {
            hapticSoft()
            setSelectedBusId(null)
            setSelectedStop(stop)
          }}
          onMapTap={() => {
            setSelectedBusId(null)
            setSelectedStop(null)
          }}
        />

        {/* Unified HUD column (exact layout from ContentView.swift) */}
        <div className="map-hud-column">
          {/* Top Route Filter Bar (LiquidGlassPillBar with sliding magnified lens) */}
          <div className="hud-pad-x hud-interactive" style={{ maxWidth: 520, width: '100%', margin: '0 auto' }}>
            <LiquidGlassPillBar<RouteFilter>
              items={['all', '530', '175', '153']}
              selection={activeFilter}
              onChange={handleFilterChange}
              onSelect={handleFilterSelectFit}
              height={44}
              renderItem={(item, isActive) => {
                const badgeColor =
                  item === 'all' ? PERM_RED : ROUTE_BY_ID[item].color
                return (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span
                      style={{
                        fontSize: 13.5,
                        fontWeight: isActive ? 700 : 600,
                        color: isActive ? '#ffffff' : 'rgba(255,255,255,0.78)',
                      }}
                    >
                      {item === 'all' ? 'Все' : item}
                    </span>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        color: '#ffffff',
                        padding: '1.5px 6px',
                        borderRadius: 999,
                        background: badgeColor,
                        lineHeight: 1.2,
                      }}
                    >
                      <RollingNumber value={countFor(item)} />
                    </span>
                  </div>
                )
              }}
            />
          </div>

          {/* Weather Pill */}
          {settings.showWeatherPill && weather && (
            <div className="hud-pad-x hud-weather-row">
              <button
                type="button"
                className="weather-pill-btn lg-smoked-capsule spring-btn hud-interactive"
                style={{ ['--press-scale' as string]: 0.92 }}
                onClick={() => {
                  hapticSoft()
                  setShowWeatherDetails(v => !v)
                }}
              >
                <WeatherIcon kind={weather.iconKind} size={15} />
                <span className="tabular">{formatWeatherTemp(weather.temperatureC)}</span>
                {showWeatherDetails && (
                  <span className="weather-details-text">
                    • {weather.descriptionRu}, {weather.windKmh} км/ч
                  </span>
                )}
              </button>
            </div>
          )}

          {/* Connection Error Pill */}
          {errorMessage && (
            <div className="error-banner-wrap">
              <div className="error-banner">
                <WifiOff size={14} />
                <span>{errorMessage}</span>
              </div>
            </div>
          )}

          {/* Right-edge + / - zoom pill & 3 circular Liquid Glass controls */}
          <div className={`hud-middle-controls${hasDetailCard ? ' card-open' : ''}`}>
            <div className="hud-right-stack">
              <div className="hud-spacer-top" />

              <div className="zoom-pill lg-smoked-capsule hud-interactive">
                <button
                  type="button"
                  className="zoom-pill-btn spring-btn"
                  style={{ ['--press-scale' as string]: 0.84 }}
                  onClick={() => {
                    hapticSoft()
                    mapRef.current?.zoomIn()
                  }}
                  aria-label="Приблизить"
                >
                  <Plus size={19} strokeWidth={2.6} />
                </button>
                <div className="zoom-pill-divider" />
                <button
                  type="button"
                  className="zoom-pill-btn spring-btn"
                  style={{ ['--press-scale' as string]: 0.84 }}
                  onClick={() => {
                    hapticSoft()
                    mapRef.current?.zoomOut()
                  }}
                  aria-label="Отдалить"
                >
                  <Minus size={19} strokeWidth={2.6} />
                </button>
              </div>

              <div className="hud-spacer-mid" />

              <div className="map-circle-stack hud-interactive">
                <button
                  type="button"
                  className="map-circle-btn lg-smoked-circle spring-btn"
                  style={{ ['--press-scale' as string]: 0.85 }}
                  onClick={() => {
                    hapticSoft()
                    setRefreshSpinAngle(a => a + 360)
                    refreshBuses()
                  }}
                  aria-label="Обновить автобусы"
                >
                  <RefreshCw
                    size={17}
                    strokeWidth={2.2}
                    style={{
                      transform: `rotate(${refreshSpinAngle}deg)`,
                      transition: 'transform 560ms cubic-bezier(0.34, 1.35, 0.64, 1)',
                    }}
                  />
                </button>

                <button
                  type="button"
                  className="map-circle-btn lg-smoked-circle spring-btn"
                  style={{ ['--press-scale' as string]: 0.85 }}
                  onClick={() => {
                    hapticSoft()
                    setFitBounceKey(k => k + 1)
                    mapRef.current?.fitBuses(filteredBuses)
                  }}
                  aria-label="Вместить маршрут"
                >
                  <Maximize2
                    key={fitBounceKey}
                    size={16}
                    strokeWidth={2.2}
                    className={fitBounceKey > 0 ? 'td-icon-bounce' : undefined}
                  />
                </button>

                <button
                  type="button"
                  className="map-circle-btn lg-smoked-circle spring-btn"
                  style={{ ['--press-scale' as string]: 0.85 }}
                  onClick={handleLocate}
                  aria-label="Моё местоположение"
                >
                  <Navigation
                    key={locateBounceKey}
                    size={16}
                    strokeWidth={2.2}
                    fill="#ffffff"
                    className={locateBounceKey > 0 ? 'td-icon-bounce' : undefined}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Bus / Stop Detail Card */}
          {selectedBus && (
            <div className="hud-card-slot hud-interactive">
              <BusDetailCard
                bus={selectedBus}
                onZoom={() =>
                  mapRef.current?.centerOn(selectedBus.latitude, selectedBus.longitude, 14.5)
                }
                onClose={() => setSelectedBusId(null)}
              />
            </div>
          )}

          {!selectedBus && selectedStop && (
            <div className="hud-card-slot hud-interactive">
              <StopDetailCard
                stop={selectedStop}
                estimates={stopEstimates}
                onSelectBus={bus => {
                  setSelectedStop(null)
                  setSelectedBusId(bus.id)
                  mapRef.current?.centerOn(bus.latitude, bus.longitude, 14.2)
                }}
                onClose={() => setSelectedStop(null)}
              />
            </div>
          )}
        </div>
      </div>

      {/* SCHEDULE TAB */}
      {selectedTab === 'schedule' && (
        <div className="tab-layer">
          <ScheduleView />
        </div>
      )}

      {/* SETTINGS TAB */}
      {selectedTab === 'settings' && (
        <div className="tab-layer">
          <SettingsView settings={settings} onUpdate={updateSettings} />
        </div>
      )}

      {/* FLOATING LIQUID GLASS BOTTOM TAB BAR (1:1 BottomTabBar.swift) */}
      <div className="bottom-tab-anchor">
        <div
          className={`bottom-tab-shell${visibleTabs.length <= 2 ? ' compact' : ''}`}
        >
          <LiquidGlassPillBar<AppTab>
            items={visibleTabs}
            selection={selectedTab}
            onChange={tab => {
              setSelectedTab(tab)
              setTabBounceKey(k => k + 1)
            }}
            height={settings.showTabLabels ? 62 : 54}
            renderItem={(tab, isSelected) => {
              const Icon =
                tab === 'map'
                  ? MapIcon
                  : tab === 'schedule'
                  ? Clock
                  : Settings
              const color = isSelected ? '#ffffff' : 'rgba(255,255,255,0.80)'
              if (settings.showTabLabels) {
                return (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 2.5,
                      color,
                    }}
                  >
                    <Icon
                      key={isSelected ? `${tab}-${tabBounceKey}` : tab}
                      size={20}
                      strokeWidth={isSelected ? 2.4 : 2.0}
                      className={isSelected && tabBounceKey > 0 ? 'td-icon-bounce' : undefined}
                    />
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: isSelected ? 600 : 500,
                        lineHeight: 1.1,
                      }}
                    >
                      {tabMeta[tab].title}
                    </span>
                  </div>
                )
              }
              return (
                <Icon
                  key={isSelected ? `${tab}-${tabBounceKey}` : tab}
                  size={22}
                  strokeWidth={isSelected ? 2.4 : 2.0}
                  color={color}
                  className={isSelected && tabBounceKey > 0 ? 'td-icon-bounce' : undefined}
                />
              )
            }}
          />
        </div>
      </div>
    </div>
  )
}

export default App
