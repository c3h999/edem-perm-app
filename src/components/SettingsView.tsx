import { ArrowDownCircle, ArrowUpRight, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import {
  APP_ICON_OPTIONS,
  PERM_RED,
  type AppIconOption,
  type AppSettingsState,
  type AppThemeOption,
  type MapStyleOption,
} from '../models/edemModels'
import { hapticSoft, openExternal } from '../services/telegram'
import { checkGithubUpdate, type AvailableUpdate } from '../services/weatherService'
import {
  AnimatedCheckmarkCircle,
  AppGlassBackground,
  BounceToggle,
  GlassSegmentedControl,
} from './MotionPrimitives'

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

/** 1:1 port of EdemPerm's SettingsView.swift + transitions.dev animations */
export function SettingsView({
  settings,
  onUpdate,
}: {
  settings: AppSettingsState
  onUpdate: (patch: Partial<AppSettingsState>) => void
}) {
  const [isChecking, setIsChecking] = useState(false)
  const [checkMsg, setCheckMsg] = useState<string | null>(null)
  const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdate | null>(null)

  const handleCheckUpdate = async () => {
    if (isChecking) return
    hapticSoft()
    setIsChecking(true)
    const result = await checkGithubUpdate('0.5.4')
    setAvailableUpdate(result.update)
    setCheckMsg(result.message)
    setIsChecking(false)
  }

  const handleSelectIcon = (iconId: AppIconOption, src: string) => {
    hapticSoft()
    onUpdate({ selectedAppIcon: iconId })
    // Update live browser favicon too
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (link) link.href = src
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

          {/* Иконка приложения (5 пермских и новогодних иконок 1:1) */}
          <section className="ios-section td-stagger-item" style={{ ['--stagger' as string]: 3 }}>
            <div className="ios-section-header">Иконка приложения</div>
            <div className="lg-adaptive-panel">
              {APP_ICON_OPTIONS.map((icon, idx) => {
                const isSelected = settings.selectedAppIcon === icon.id
                return (
                  <div key={icon.id}>
                    <button
                      type="button"
                      className="ios-icon-row spring-btn"
                      style={{ ['--press-scale' as string]: 0.985 }}
                      onClick={() => handleSelectIcon(icon.id, icon.src)}
                    >
                      <img
                        src={icon.src}
                        alt={icon.title}
                        style={{
                          width: 50,
                          height: 50,
                          borderRadius: 12,
                          objectFit: 'cover',
                          border: isSelected
                            ? `2.5px solid ${PERM_RED}`
                            : '0.8px solid rgba(128,128,128,0.28)',
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 16, fontWeight: 600 }}>{icon.title}</div>
                        {icon.badge && (
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 500,
                              color: PERM_RED,
                              marginTop: 2,
                            }}
                          >
                            {icon.badge}
                          </div>
                        )}
                      </div>
                      {isSelected && <AnimatedCheckmarkCircle color={PERM_RED} />}
                    </button>
                    {idx < APP_ICON_OPTIONS.length - 1 && (
                      <div className="ios-row-divider" />
                    )}
                  </div>
                )
              })}
            </div>
            <div className="ios-section-footer">
              Выберите пермскую или новогоднюю иконку приложения.
            </div>
          </section>

          {/* О приложении */}
          <section className="ios-section td-stagger-item" style={{ ['--stagger' as string]: 4 }}>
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
              <div className="ios-info-row">
                <span>Версия</span>
                <span style={{ color: 'var(--ios-secondary)' }} className="tabular">
                  0.5.4 (12)
                </span>
              </div>
              <div className="ios-row-divider" />

              {availableUpdate ? (
                <button
                  type="button"
                  className="ios-info-row spring-btn"
                  style={{ width: '100%', ['--press-scale' as string]: 0.98 }}
                  onClick={() => {
                    hapticSoft()
                    openExternal(availableUpdate.downloadUrl)
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      color: PERM_RED,
                      fontWeight: 600,
                    }}
                  >
                    <ArrowDownCircle size={18} />
                    Скачать обновление v{availableUpdate.version}
                  </span>
                  <ArrowUpRight size={15} color={PERM_RED} />
                </button>
              ) : (
                <button
                  type="button"
                  className="ios-info-row spring-btn"
                  style={{ width: '100%', ['--press-scale' as string]: 0.98 }}
                  onClick={handleCheckUpdate}
                  disabled={isChecking}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <RefreshCw
                      size={16}
                      style={
                        isChecking
                          ? { animation: 'spinRefresh 0.8s linear infinite' }
                          : undefined
                      }
                    />
                    Проверить обновления
                  </span>
                  {checkMsg && (
                    <span style={{ fontSize: 12.5, color: 'var(--ios-secondary)' }}>
                      {checkMsg}
                    </span>
                  )}
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
