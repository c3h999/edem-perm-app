import { useRef, useState } from 'react'
import {
  type AppSettingsState,
  type AppThemeOption,
  type MapStyleOption,
} from '../models/edemModels'
import { hapticSelection, hapticSoft } from '../services/telegram'
import {
  AppGlassBackground,
  BounceToggle,
  GlassSegmentedControl,
} from './MotionPrimitives'
import { StatsPanelModal } from './StatsPanelModal'

const THEME_TITLES: Record<AppThemeOption, string> = {
  auto: 'Авто',
  light: 'Светлая',
  dark: 'Тёмная',
}

const MAP_STYLE_TITLES: Record<MapStyleOption, string> = {
  light: 'Светлая',
  dark: 'Тёмная',
  hybrid: 'Гибрид',
}

/** 1:1 port of EdemPerm's SettingsView.swift (clean Mini App version without iOS icon/update rows) */
export function SettingsView({
  settings,
  onUpdate,
}: {
  settings: AppSettingsState
  onUpdate: (patch: Partial<AppSettingsState>) => void
}) {
  const [showStats, setShowStats] = useState(false)
  const tapCountRef = useRef(0)
  const tapTimerRef = useRef<number | null>(null)

  const handleVersionTap = () => {
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current)
    tapCountRef.current += 1
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0
      hapticSoft()
      setShowStats(true)
      return
    }
    if (tapCountRef.current >= 3) {
      hapticSelection()
    }
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0
    }, 2200)
  }

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <AppGlassBackground />
      <div className="ios-page-scroll">
        <div className="ios-page-content td-page-enter">
          <h1 className="ios-nav-title">Настройки</h1>

          {/* Оформление */}
          <section className="ios-section td-stagger-item" style={{ ['--stagger' as string]: 0 }}>
            <div className="ios-section-header">Оформление</div>
            <GlassSegmentedControl
              options={['auto', 'light', 'dark'] as AppThemeOption[]}
              selection={settings.appTheme}
              onChange={appTheme => onUpdate({ appTheme })}
              title={o => THEME_TITLES[o]}
            />
          </section>

          {/* Нижний таббар */}
          <section className="ios-section td-stagger-item" style={{ ['--stagger' as string]: 1 }}>
            <div className="ios-section-header">Нижний таббар</div>
            <div className="lg-adaptive-panel">
              <BounceToggle
                label="Вкладка «Карта»"
                checked={settings.showMapTab}
                disabled={!settings.showScheduleTab}
                onChange={showMapTab => onUpdate({ showMapTab })}
              />
              <div className="ios-row-divider" />
              <BounceToggle
                label="Вкладка «Расписание»"
                checked={settings.showScheduleTab}
                disabled={!settings.showMapTab}
                onChange={showScheduleTab => onUpdate({ showScheduleTab })}
              />
              <div className="ios-row-divider" />
              <BounceToggle
                label="Показывать названия вкладок"
                checked={settings.showTabLabels}
                onChange={showTabLabels => onUpdate({ showTabLabels })}
              />
            </div>
            <div className="ios-section-footer">
              Нижняя панель автоматически адаптируется под выбранные вкладки. Вкладка «Настройки» всегда остаётся доступной.
            </div>
          </section>

          {/* Карта */}
          <section className="ios-section td-stagger-item" style={{ ['--stagger' as string]: 2 }}>
            <div className="ios-section-header">Карта</div>
            <GlassSegmentedControl
              options={['light', 'dark', 'hybrid'] as MapStyleOption[]}
              selection={settings.mapStyle}
              onChange={mapStyle => onUpdate({ mapStyle })}
              title={o => MAP_STYLE_TITLES[o]}
            />
            <div className="lg-adaptive-panel" style={{ marginTop: 2 }}>
              <BounceToggle
                label="Показывать линии маршрутов"
                checked={settings.showRouteLines}
                onChange={showRouteLines => onUpdate({ showRouteLines })}
              />
              <div className="ios-row-divider" />
              <BounceToggle
                label="Показывать остановки"
                checked={settings.showBusStops}
                onChange={showBusStops => onUpdate({ showBusStops })}
              />
              <div className="ios-row-divider" />
              <BounceToggle
                label="Показывать погоду на карте"
                checked={settings.showWeatherPill}
                onChange={showWeatherPill => onUpdate({ showWeatherPill })}
              />
            </div>
          </section>

          {/* О приложении */}
          <section className="ios-section td-stagger-item" style={{ ['--stagger' as string]: 3 }}>
            <div className="ios-section-header">О приложении</div>
            <div className="lg-adaptive-panel">
              <div className="ios-info-row">
                <span>Приложение</span>
                <span style={{ color: 'var(--ios-secondary)' }}>Едем Пермь</span>
              </div>
              <div className="ios-row-divider" />
              <div className="ios-info-row">
                <span>Маршруты</span>
                <span style={{ color: 'var(--ios-secondary)' }} className="tabular">
                  530 • 175 • 153
                </span>
              </div>
              <div className="ios-row-divider" />
              <div className="ios-info-row">
                <span>Источник ГЛОНАСС</span>
                <span style={{ color: 'var(--ios-secondary)' }}>
                  transport.permkrai.ru
                </span>
              </div>
              <div className="ios-row-divider" />
              <div
                className="ios-info-row"
                onClick={handleVersionTap}
                style={{ cursor: 'default' }}
              >
                <span>Версия</span>
                <span style={{ color: 'var(--ios-secondary)' }} className="tabular">
                  0.5.4 (12)
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>

      {showStats && <StatsPanelModal onClose={() => setShowStats(false)} />}
    </div>
  )
}
