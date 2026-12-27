import {
  Car,
  Compass,
  Crosshair,
  Gauge,
  MapPin,
  Radio,
  X,
} from 'lucide-react'
import {
  compassDirection,
  formattedDistance,
  formattedStateNumber,
  formattedUpdateAge,
  ROUTE_BY_ID,
  type BusStop,
  type BusVehicle,
  type StopArrivalEstimate,
} from '../models/edemModels'
import { hapticSoft } from '../services/telegram'
import { RollingNumber } from './MotionPrimitives'

export function BusDetailCard({
  bus,
  onZoom,
  onClose,
}: {
  bus: BusVehicle
  onZoom: () => void
  onClose: () => void
}) {
  const route = ROUTE_BY_ID[bus.route]

  return (
    <div className="edem-detail-card lg-smoked-card">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span
          className="tabular"
          style={{
            fontSize: 19,
            fontWeight: 800,
            color: '#fff',
            padding: '5px 12px',
            borderRadius: 999,
            background: route.color,
            flexShrink: 0,
          }}
        >
          {route.number}
        </span>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 16.5,
              fontWeight: 700,
              color: '#fff',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {route.title}
          </div>
          <div
            style={{
              fontSize: 12,
              color: 'rgba(255,255,255,0.75)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              marginTop: 1,
            }}
          >
            {bus.routeName}
          </div>
        </div>

        <button
          className="spring-btn"
          style={{
            ['--press-scale' as string]: 0.85,
            width: 30,
            height: 30,
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.16)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'rgba(255,255,255,0.85)',
            flexShrink: 0,
          }}
          onClick={() => {
            hapticSoft()
            onClose()
          }}
          aria-label="Закрыть"
        >
          <X size={16} />
        </button>
      </div>

      <div className="edem-detail-divider" />

      <div className="edem-info-grid">
        <div className="edem-info-badge">
          <span className="edem-info-label">
            <Car size={11} /> Госномер
          </span>
          <span className="edem-info-value tabular">
            {formattedStateNumber(bus.stateNumber)}
          </span>
        </div>

        <div className="edem-info-badge">
          <span className="edem-info-label">
            <Gauge size={11} /> Скорость
          </span>
          <span className="edem-info-value tabular">
            {bus.speed > 0 ? (
              <>
                <RollingNumber value={bus.speed} /> км/ч
              </>
            ) : (
              'Стоит'
            )}
          </span>
        </div>

        <div className="edem-info-badge">
          <span className="edem-info-label">
            <Compass size={11} /> Курс
          </span>
          <span className="edem-info-value">{compassDirection(bus.course)}</span>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            color: 'rgba(255,255,255,0.78)',
          }}
        >
          <Radio size={13} />
          Сигнал: {formattedUpdateAge(bus.deviceTimeMs)}
        </span>

        <button
          className="spring-btn"
          style={{
            ['--press-scale' as string]: 0.92,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            borderRadius: 999,
            background: route.color,
            color: '#fff',
            fontSize: 14,
            fontWeight: 600,
          }}
          onClick={() => {
            hapticSoft()
            onZoom()
          }}
        >
          <Crosshair size={14} />
          Приблизить
        </button>
      </div>
    </div>
  )
}

export function StopDetailCard({
  stop,
  estimates,
  onSelectBus,
  onClose,
}: {
  stop: BusStop
  estimates: StopArrivalEstimate[]
  onSelectBus: (bus: BusVehicle) => void
  onClose: () => void
}) {
  return (
    <div className="edem-detail-card lg-smoked-card">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            background: 'rgba(240, 56, 61, 0.22)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <MapPin size={19} color="#F0383D" />
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16.5, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>
            {stop.name}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap',
              marginTop: 4,
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: 'rgba(255,255,255,0.78)',
              }}
            >
              {stop.direction === 'toPerm' ? 'В сторону Перми' : 'Из Перми'}
            </span>
            {stop.routes.map(rId => (
              <span
                key={rId}
                className="tabular"
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  color: '#fff',
                  padding: '1.5px 6px',
                  borderRadius: 999,
                  background: ROUTE_BY_ID[rId].color,
                }}
              >
                {rId}
              </span>
            ))}
          </div>
        </div>

        <button
          className="spring-btn"
          style={{
            ['--press-scale' as string]: 0.85,
            width: 30,
            height: 30,
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.16)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'rgba(255,255,255,0.85)',
            flexShrink: 0,
          }}
          onClick={() => {
            hapticSoft()
            onClose()
          }}
          aria-label="Закрыть"
        >
          <X size={16} />
        </button>
      </div>

      <div className="edem-detail-divider" />

      {estimates.length === 0 ? (
        <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.78)', padding: '3px 0' }}>
          Нет автобусов, которые сейчас едут к этой остановке в данном направлении.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {estimates.slice(0, 3).map(est => {
            const r = ROUTE_BY_ID[est.bus.route]
            return (
              <button
                key={est.id}
                className="edem-estimate-btn spring-btn"
                style={{ ['--press-scale' as string]: 0.96 }}
                onClick={() => {
                  hapticSoft()
                  onSelectBus(est.bus)
                }}
              >
                <span
                  className="tabular"
                  style={{
                    fontSize: 14,
                    fontWeight: 800,
                    color: '#fff',
                    padding: '4px 9px',
                    borderRadius: 999,
                    background: r.color,
                  }}
                >
                  {r.number}
                </span>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: '#fff' }}>
                    Едет {est.directionLabel}
                  </div>
                  <div
                    className="tabular"
                    style={{ fontSize: 11, color: 'rgba(255,255,255,0.75)' }}
                  >
                    {formattedStateNumber(est.bus.stateNumber)} •{' '}
                    {formattedDistance(est.distanceMeters)}
                  </div>
                </div>

                <span
                  className="tabular"
                  style={{
                    fontSize: 14.5,
                    fontWeight: 700,
                    color: '#fff',
                    padding: '4px 9px',
                    borderRadius: 999,
                    background: `${r.color}d9`,
                  }}
                >
                  ~<RollingNumber value={est.etaMinutes} /> мин
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
