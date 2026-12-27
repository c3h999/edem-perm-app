import { useEffect, useState } from 'react'
import {
  countdownText,
  getPermMinutes,
  ROUTE_BY_ID,
  type TrackedRouteId,
} from '../models/edemModels'
import {
  AppGlassBackground,
  GlassSegmentedControl,
  RollingNumber,
} from './MotionPrimitives'

interface ScheduledDeparture {
  time: string
  totalMinutes: number
  route: TrackedRouteId
  note?: string
}

interface ScheduleSection {
  id: string
  title: string
  subtitle: string
  accentRoute: TrackedRouteId
  departures: ScheduledDeparture[]
}

function dep(time: string, route: TrackedRouteId, note?: string): ScheduledDeparture {
  const [h, m] = time.split(':').map(Number)
  return { time, totalMinutes: h * 60 + m, route, note }
}

const POLAZNA_SECTIONS: ScheduleSection[] = [
  {
    id: 'polazna-perm',
    title: 'Полазна → Пермь',
    subtitle: 'От автовокзала Полазны • №530 и №153 (Дивья — Пермь)',
    accentRoute: '530',
    departures: [
      dep('05:44', '530'),
      dep('06:14', '530'),
      dep('06:27', '153', '153'),
      dep('07:14', '530'),
      dep('08:04', '530'),
      dep('08:24', '530'),
      dep('09:04', '530'),
      dep('09:24', '530'),
      dep('10:14', '530'),
      dep('10:44', '530'),
      dep('11:04', '530'),
      dep('11:07', '153', '153'),
      dep('11:44', '530'),
      dep('12:04', '530'),
      dep('12:44', '530'),
      dep('13:14', '530'),
      dep('14:24', '530'),
      dep('14:54', '530'),
      dep('15:24', '530'),
      dep('15:54', '530'),
      dep('16:34', '530'),
      dep('17:29', '530'),
      dep('17:44', '530'),
      dep('18:14', '530'),
      dep('18:47', '153', '153'),
      dep('18:54', '530'),
      dep('19:14', '530'),
      dep('19:54', '530'),
      dep('20:14', '530'),
      dep('21:14', '530'),
      dep('21:59', '530'),
    ],
  },
  {
    id: 'polazna-perm-175',
    title: 'Полазна → Пермь (№175)',
    subtitle: 'От автовокзала Полазны • маршрут №175',
    accentRoute: '175',
    departures: [
      dep('06:20', '175'),
      dep('09:15', '175'),
      dep('12:25', '175'),
      dep('17:15', '175'),
    ],
  },
  {
    id: 'polazna-dobryanka',
    title: 'Полазна → Добрянка',
    subtitle: 'От автовокзала Полазны • маршрут №530',
    accentRoute: '530',
    departures: [
      dep('06:37', '530'),
      dep('07:17', '530'),
      dep('07:37', '530'),
      dep('08:27', '530'),
      dep('08:57', '530'),
      dep('09:42', '530'),
      dep('10:12', '530'),
      dep('10:57', '530'),
      dep('11:27', '530'),
      dep('12:37', '530'),
      dep('13:07', '530'),
      dep('13:32', '530'),
      dep('14:07', '530'),
      dep('14:27', '530'),
      dep('15:17', '530'),
      dep('15:57', '530'),
      dep('16:22', '530'),
      dep('17:07', '530'),
      dep('17:27', '530'),
      dep('18:07', '530'),
      dep('18:27', '530'),
      dep('19:17', '530'),
      dep('19:27', '530'),
      dep('20:07', '530'),
      dep('20:27', '530'),
      dep('20:47', '530'),
      dep('21:27', '530'),
      dep('21:57', '530'),
    ],
  },
  {
    id: 'polazna-divya',
    title: 'Полазна → Дивья',
    subtitle: 'От автовокзала Полазны • маршрут №153',
    accentRoute: '153',
    departures: [
      dep('10:15', '153'),
      dep('17:55', '153'),
      dep('22:55', '153'),
    ],
  },
]

const PERM_SECTIONS: ScheduleSection[] = [
  {
    id: 'perm-polazna-dobryanka',
    title: 'Пермь → Полазна / Добрянка',
    subtitle: 'От автовокзала Пермь',
    accentRoute: '530',
    departures: [
      dep('05:30', '530'),
      dep('06:10', '530'),
      dep('06:30', '530'),
      dep('07:20', '530'),
      dep('07:50', '530'),
      dep('08:35', '530'),
      dep('09:05', '530'),
      dep('09:50', '530'),
      dep('10:20', '530'),
      dep('11:30', '530'),
      dep('12:00', '530'),
      dep('12:25', '530'),
      dep('13:00', '530'),
      dep('13:20', '530'),
      dep('14:10', '530'),
      dep('14:50', '530'),
      dep('15:15', '530'),
      dep('16:00', '530'),
      dep('16:20', '530'),
      dep('17:00', '530'),
      dep('17:20', '530'),
      dep('18:10', '530'),
      dep('18:20', '530'),
      dep('19:00', '530'),
      dep('19:20', '530'),
      dep('19:40', '530'),
      dep('20:20', '530'),
      dep('20:50', '530'),
    ],
  },
]

type ScheduleOrigin = 'Из Полазны' | 'Из Перми'

/** 1:1 port of EdemPerm's ScheduleView.swift + transitions.dev staggered blur & rolling numbers */
export function ScheduleView() {
  const [selectedOrigin, setSelectedOrigin] = useState<ScheduleOrigin>('Из Полазны')
  const [currentMinutes, setCurrentMinutes] = useState(() => getPermMinutes())

  useEffect(() => {
    const id = window.setInterval(() => setCurrentMinutes(getPermMinutes()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  const sections =
    selectedOrigin === 'Из Полазны' ? POLAZNA_SECTIONS : PERM_SECTIONS

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <AppGlassBackground />
      <div className="ios-page-scroll">
        <div className="ios-page-content td-page-enter">
          <h1 className="ios-nav-title">Расписание</h1>

          <GlassSegmentedControl
            options={['Из Полазны', 'Из Перми'] as ScheduleOrigin[]}
            selection={selectedOrigin}
            onChange={setSelectedOrigin}
            title={o => o}
          />

          <div
            key={selectedOrigin}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            {sections.map((section, sIdx) => {
              const accent = ROUTE_BY_ID[section.accentRoute]
              const nextIndex = section.departures.findIndex(
                d => d.totalMinutes >= currentMinutes
              )
              const nextDep = nextIndex >= 0 ? section.departures[nextIndex] : null

              return (
                <section
                  key={section.id}
                  className="schedule-card lg-adaptive-panel td-stagger-item"
                  style={{ ['--stagger' as string]: sIdx }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                    <span
                      className="tabular"
                      style={{
                        fontSize: 16,
                        fontWeight: 800,
                        color: '#fff',
                        padding: '5px 10px',
                        borderRadius: 999,
                        background: accent.color,
                        flexShrink: 0,
                      }}
                    >
                      {accent.number}
                    </span>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.2 }}>
                        {section.title}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--ios-secondary)',
                          marginTop: 2,
                        }}
                      >
                        {section.subtitle}
                      </div>
                    </div>
                  </div>

                  {nextDep ? (
                    (() => {
                      const nextRoute = ROUTE_BY_ID[nextDep.route]
                      const diff = nextDep.totalMinutes - currentMinutes
                      return (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '8px 12px',
                            borderRadius: 12,
                            background: `${nextRoute.color}1f`,
                          }}
                        >
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              background: nextRoute.color,
                              flexShrink: 0,
                            }}
                          />
                          <span style={{ fontSize: 14.5, fontWeight: 700 }} className="tabular">
                            Ближайший: <RollingNumber value={nextDep.time} />
                          </span>
                          {nextDep.route !== section.accentRoute && (
                            <span
                              className="tabular"
                              style={{
                                fontSize: 10.5,
                                fontWeight: 800,
                                color: '#fff',
                                padding: '2px 6px',
                                borderRadius: 999,
                                background: nextRoute.color,
                              }}
                            >
                              №{nextRoute.number}
                            </span>
                          )}
                          <span style={{ flex: 1 }} />
                          <span
                            className="tabular"
                            style={{
                              fontSize: 12.5,
                              fontWeight: 600,
                              color: nextRoute.color,
                            }}
                          >
                            {countdownText(diff)}
                          </span>
                        </div>
                      )
                    })()
                  ) : (
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 500,
                        color: 'var(--ios-secondary)',
                        padding: '6px 12px',
                        borderRadius: 10,
                        background: 'var(--ios-cell-bg)',
                      }}
                    >
                      На сегодня рейсы завершены
                    </div>
                  )}

                  <div className="schedule-grid">
                    {section.departures.map((d, idx) => {
                      const isPast = d.totalMinutes < currentMinutes
                      const isNext = idx === nextIndex
                      const depRoute = ROUTE_BY_ID[d.route]
                      return (
                        <div
                          key={`${d.time}-${d.route}-${idx}`}
                          className={`schedule-cell${isNext ? ' next' : isPast ? ' past' : ''}`}
                          style={
                            isNext
                              ? { background: depRoute.color }
                              : d.note
                              ? { border: `1px solid ${depRoute.color}73` }
                              : undefined
                          }
                        >
                          <span>{d.time}</span>
                          {d.note && (
                            <span
                              style={{
                                fontSize: 9.5,
                                fontWeight: 800,
                                marginTop: 1,
                                color: isNext ? 'rgba(255,255,255,0.9)' : depRoute.color,
                              }}
                            >
                              №{depRoute.number}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
