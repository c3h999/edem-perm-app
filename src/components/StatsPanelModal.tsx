import {
  BarChart3,
  Lock,
  LogOut,
  RefreshCw,
  Smartphone,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { PERM_RED, ROUTE_BY_ID } from '../models/edemModels'
import {
  fetchVisitStats,
  getSavedAdminPin,
  isAnalyticsConfigured,
  saveAdminPin,
  type StatsPeriod,
  type VisitStatsPayload,
} from '../services/analyticsService'
import { hapticSelection, hapticSoft } from '../services/telegram'
import { GlassSegmentedControl, RollingNumber } from './MotionPrimitives'

const PERIOD_LABELS: Record<StatsPeriod, string> = {
  '24h': '24 ч',
  '7d': '7 дней',
  '30d': '30 дней',
  all: 'Всё',
}

const PLATFORM_LABELS: Record<string, string> = {
  ios: 'Telegram iOS / iPhone',
  android: 'Telegram Android',
  desktop: 'Telegram ПК',
  web: 'Браузер',
}

export function StatsPanelModal({ onClose }: { onClose: () => void }) {
  const configured = isAnalyticsConfigured()
  const [pinInput, setPinInput] = useState(() => getSavedAdminPin())
  const [unlockedPin, setUnlockedPin] = useState<string>(() => getSavedAdminPin())
  const [period, setPeriod] = useState<StatsPeriod>('7d')
  const [stats, setStats] = useState<VisitStatsPayload | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shakePin, setShakePin] = useState(false)
  const [selectedBarIdx, setSelectedBarIdx] = useState<number | null>(null)
  const [spinAngle, setSpinAngle] = useState(0)

  const loadStats = useCallback(async (pin: string, p: StatsPeriod) => {
    if (!configured || !pin) return
    setLoading(true)
    setError(null)
    try {
      const data = await fetchVisitStats(pin, p)
      setStats(data)
      setUnlockedPin(pin)
      saveAdminPin(pin)
      setSelectedBarIdx(null)
    } catch (err) {
      if (err instanceof Error && err.message === 'TOO_MANY_ATTEMPTS') {
        setError('Слишком много неверных попыток. Повторите через 15 минут.')
        setShakePin(true)
        window.setTimeout(() => setShakePin(false), 360)
      } else if (err instanceof Error && err.message === 'INVALID_PIN') {
        setError('Неверный пароль / PIN-код')
        setUnlockedPin('')
        saveAdminPin('')
        setShakePin(true)
        window.setTimeout(() => setShakePin(false), 360)
      } else {
        setError('Не удалось загрузить статистику')
      }
    } finally {
      setLoading(false)
    }
  }, [configured])

  useEffect(() => {
    if (configured && unlockedPin) {
      loadStats(unlockedPin, period)
    }
  }, [configured, unlockedPin, period, loadStats])

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!pinInput.trim()) return
    hapticSoft()
    loadStats(pinInput.trim(), period)
  }

  const maxVisitsInSeries = Math.max(
    1,
    ...(stats?.series.map(s => s.visits) ?? [1])
  )
  const totalPlatforms = Math.max(
    1,
    stats?.platforms.reduce((acc, p) => acc + p.count, 0) ?? 1
  )
  const totalRoutes = Math.max(
    1,
    stats?.routes.reduce((acc, r) => acc + r.count, 0) ?? 1
  )

  return (
    <div
      className="stats-backdrop"
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="stats-sheet lg-smoked-card">
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                background: 'rgba(227, 30, 36, 0.24)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ff6b70',
              }}
            >
              <BarChart3 size={19} />
            </div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 700, color: '#fff' }}>
                Статистика «Едем Пермь»
              </div>
              <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.65)' }}>
                Часовой пояс Перми (UTC+5)
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {unlockedPin && stats && (
              <>
                <button
                  type="button"
                  className="spring-btn"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: 'rgba(255,255,255,0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#fff',
                  }}
                  onClick={() => {
                    hapticSoft()
                    setSpinAngle(a => a + 360)
                    loadStats(unlockedPin, period)
                  }}
                  aria-label="Обновить статистику"
                >
                  <RefreshCw
                    size={15}
                    style={{
                      transform: `rotate(${spinAngle}deg)`,
                      transition: 'transform 540ms cubic-bezier(0.34, 1.35, 0.64, 1)',
                    }}
                  />
                </button>
                <button
                  type="button"
                  className="spring-btn"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: 'rgba(255,255,255,0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'rgba(255,255,255,0.8)',
                  }}
                  onClick={() => {
                    hapticSoft()
                    saveAdminPin('')
                    setUnlockedPin('')
                    setPinInput('')
                    setStats(null)
                  }}
                  aria-label="Заблокировать"
                >
                  <LogOut size={14} />
                </button>
              </>
            )}
            <button
              type="button"
              className="spring-btn"
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
              }}
              onClick={onClose}
              aria-label="Закрыть"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="edem-detail-divider" />

        {!configured ? (
          <div
            style={{
              padding: '12px 4px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              fontSize: 13.5,
              lineHeight: 1.45,
              color: 'rgba(255,255,255,0.85)',
            }}
          >
            <div style={{ fontWeight: 700, color: '#fff', fontSize: 15 }}>
              База Supabase ещё не подключена
            </div>
            <div>
              Выполни файл <code>supabase/setup.sql</code> в Supabase SQL Editor и добавь
              <code> VITE_SUPABASE_URL</code> и <code>VITE_SUPABASE_ANON_KEY</code>.
            </div>
          </div>
        ) : !unlockedPin || !stats ? (
          <form
            onSubmit={handlePinSubmit}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              padding: '10px 0 4px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13.5,
                color: 'rgba(255,255,255,0.8)',
              }}
            >
              <Lock size={15} color="#ff6b70" />
              <span>Введите секретный PIN-код владельца</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="password"
                value={pinInput}
                onChange={e => setPinInput(e.target.value)}
                placeholder="Пароль или PIN"
                autoFocus
                className={`stats-pin-input${shakePin ? ' shake' : ''}`}
              />
              <button
                type="submit"
                className="spring-btn"
                disabled={loading}
                style={{
                  width: '100%',
                  height: 44,
                  borderRadius: 13,
                  background: PERM_RED,
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: 15,
                }}
              >
                {loading ? 'Проверяем…' : 'Войти'}
              </button>
            </div>

            {error && (
              <div style={{ fontSize: 12.5, color: '#f87171', fontWeight: 600 }}>
                {error}
              </div>
            )}
          </form>
        ) : (
          <div className="stats-scroll-body">
            {/* Online live badge */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '9px 12px',
                borderRadius: 14,
                background: 'rgba(34, 197, 94, 0.14)',
                border: '1px solid rgba(34, 197, 94, 0.28)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="stats-online-dot" />
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                  Онлайн за 15 мин
                </span>
              </div>
              <span style={{ fontSize: 17, fontWeight: 800, color: '#4ade80' }}>
                <RollingNumber value={stats.summary.online15m} />
              </span>
            </div>

            {/* 5 Period KPI Cards */}
            <div className="stats-kpi-grid">
              {[
                { label: 'Сегодня', data: stats.summary.today, highlight: true },
                { label: 'Вчера', data: stats.summary.yesterday },
                { label: '7 дней', data: stats.summary.week },
                { label: '30 дней', data: stats.summary.month },
                { label: 'Всё время', data: stats.summary.allTime },
              ].map(card => (
                <div
                  key={card.label}
                  className="stats-kpi-card"
                  style={
                    card.highlight
                      ? {
                          background: 'rgba(227, 30, 36, 0.22)',
                          borderColor: 'rgba(227, 30, 36, 0.45)',
                        }
                      : undefined
                  }
                >
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)' }}>
                    {card.label}
                  </div>
                  <div
                    style={{
                      fontSize: 21,
                      fontWeight: 800,
                      lineHeight: 1.15,
                      marginTop: 2,
                    }}
                  >
                    <RollingNumber value={card.data.visits} />
                  </div>
                  <div
                    className="tabular"
                    style={{
                      fontSize: 11,
                      color: 'rgba(255,255,255,0.68)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      marginTop: 2,
                    }}
                  >
                    <Users size={10} /> {card.data.unique} уник.
                  </div>
                </div>
              ))}
            </div>

            {/* Period Switcher */}
            <GlassSegmentedControl
              options={['24h', '7d', '30d', 'all'] as StatsPeriod[]}
              selection={period}
              onChange={next => {
                hapticSelection()
                setPeriod(next)
              }}
              title={p => PERIOD_LABELS[p]}
            />

            {/* Animated Bar Chart */}
            <div className="stats-chart-box">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                  fontSize: 12,
                  color: 'rgba(255,255,255,0.75)',
                }}
              >
                <span>Динамика визитов</span>
                {selectedBarIdx !== null && stats.series[selectedBarIdx] ? (
                  <span className="tabular" style={{ color: '#fff', fontWeight: 700 }}>
                    {stats.series[selectedBarIdx].label}:{' '}
                    {stats.series[selectedBarIdx].visits} ({stats.series[selectedBarIdx].unique} уник.)
                  </span>
                ) : (
                  <span>Тап по столбцу</span>
                )}
              </div>

              {stats.series.length === 0 ? (
                <div
                  style={{
                    height: 96,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12.5,
                    color: 'rgba(255,255,255,0.55)',
                  }}
                >
                  Пока нет визитов за этот период
                </div>
              ) : (
                <div className="stats-bars">
                  {stats.series.map((pt, idx) => {
                    const pct = pt.visits > 0 ? Math.max(8, (pt.visits / maxVisitsInSeries) * 100) : 3
                    const isSel = selectedBarIdx === idx
                    const showTick =
                      stats.series.length <= 8 ||
                      idx === 0 ||
                      idx === stats.series.length - 1 ||
                      idx % Math.ceil(stats.series.length / 6) === 0
                    return (
                      <button
                        key={`${pt.label}-${idx}`}
                        type="button"
                        className="stats-bar-col"
                        onClick={() => {
                          hapticSelection()
                          setSelectedBarIdx(prev => (prev === idx ? null : idx))
                        }}
                      >
                        <div className="stats-bar-track">
                          <div
                            className="stats-bar-fill"
                            style={{
                              height: `${pct}%`,
                              background: isSel
                                ? '#ffffff'
                                : pt.visits > 0
                                ? PERM_RED
                                : 'rgba(255,255,255,0.12)',
                            }}
                          />
                        </div>
                        <span className="stats-bar-label tabular">
                          {showTick ? pt.shortLabel : ''}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Platforms Breakdown */}
            {stats.platforms.length > 0 && (
              <div className="stats-chart-box">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    color: 'rgba(255,255,255,0.75)',
                    marginBottom: 8,
                  }}
                >
                  <Smartphone size={13} />
                  <span>Устройства за период</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {stats.platforms.map(p => {
                    const pct = Math.round((p.count / totalPlatforms) * 100)
                    return (
                      <div key={p.platform} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 12.5,
                          }}
                        >
                          <span>{PLATFORM_LABELS[p.platform] || p.platform}</span>
                          <span className="tabular" style={{ fontWeight: 700 }}>
                            {p.count} ({pct}%)
                          </span>
                        </div>
                        <div className="stats-progress-track">
                          <div
                            className="stats-progress-fill"
                            style={{ width: `${pct}%`, background: '#3b82f6' }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Popular Routes Breakdown */}
            {stats.routes.length > 0 && (
              <div className="stats-chart-box">
                <div
                  style={{
                    fontSize: 12,
                    color: 'rgba(255,255,255,0.75)',
                    marginBottom: 8,
                  }}
                >
                  Выбор маршрутов на карте
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {stats.routes.map(r => {
                    const def = ROUTE_BY_ID[r.route]
                    const pct = Math.round((r.count / totalRoutes) * 100)
                    return (
                      <div key={r.route} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 12.5,
                          }}
                        >
                          <span>
                            №{def.number} — {def.title}
                          </span>
                          <span className="tabular" style={{ fontWeight: 700 }}>
                            {r.count} ({pct}%)
                          </span>
                        </div>
                        <div className="stats-progress-track">
                          <div
                            className="stats-progress-fill"
                            style={{ width: `${pct}%`, background: def.color }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
