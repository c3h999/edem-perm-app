/**
 * 1:1 SVG ports of EdemPerm's iconic 3D markers:
 * - BusMarkerView.swift (detailed top-down 3D Perm red bus with headlight cones, windshield, AC pod, brake lights)
 * - MapMarkerIcons.swift (3D isometric Perm bus stop shelter + Perm-red teardrop user pin)
 */

export function createTopDown3DBusSVG(isMoving: boolean): string {
  const cones = isMoving
    ? `
      <defs>
        <linearGradient id="hlCone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFF5C2" stop-opacity="0"/>
          <stop offset="100%" stop-color="#FFF5C2" stop-opacity="0.62"/>
        </linearGradient>
      </defs>
      <polygon points="10,1 18,1 14,15" fill="url(#hlCone)"/>
      <polygon points="22,1 30,1 26,15" fill="url(#hlCone)"/>
    `
    : ''

  return `
    <svg width="40" height="72" viewBox="0 0 40 72" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;overflow:visible">
      <defs>
        <linearGradient id="chassis" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFFFFF"/>
          <stop offset="100%" stop-color="#D9D9D9"/>
        </linearGradient>
        <linearGradient id="bodyRed" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#F52B36"/>
          <stop offset="50%" stop-color="#DE1C24"/>
          <stop offset="100%" stop-color="#9E0F17"/>
        </linearGradient>
        <linearGradient id="roofDeck" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#F02630"/>
          <stop offset="100%" stop-color="#CC171F"/>
        </linearGradient>
        <linearGradient id="windshield" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#121A29"/>
          <stop offset="100%" stop-color="#334D70"/>
        </linearGradient>
        <linearGradient id="acPod" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFFFFF"/>
          <stop offset="100%" stop-color="#D1D1D6"/>
        </linearGradient>
        <filter id="busShadow" x="-30%" y="-20%" width="170%" height="150%">
          <feDropShadow dx="2" dy="3" stdDeviation="2.4" flood-color="#000000" flood-opacity="0.45"/>
        </filter>
      </defs>

      ${cones}

      <g filter="url(#busShadow)">
        <!-- Side mirrors -->
        <rect x="5" y="21" width="5" height="2.4" rx="1.2" fill="#1F242E"/>
        <rect x="30" y="21" width="5" height="2.4" rx="1.2" fill="#1F242E"/>

        <!-- Outer white metallic Perm side-stripe chassis -->
        <rect x="9" y="13" width="22" height="50" rx="7" fill="url(#chassis)"/>

        <!-- Sculpted 3D Perm red bus body -->
        <rect x="10" y="14" width="20" height="48" rx="6" fill="url(#bodyRed)"/>

        <!-- Raised inner roof deck -->
        <rect x="11.2" y="16" width="17.6" height="44" rx="4.5" fill="url(#roofDeck)" stroke="rgba(255,255,255,0.28)" stroke-width="0.6"/>

        <!-- Panoramic curved front windshield + amber LED strip -->
        <rect x="11.6" y="17.2" width="16.8" height="10" rx="4.2" fill="url(#windshield)" stroke="rgba(255,255,255,0.45)" stroke-width="0.7"/>
        <rect x="15.4" y="18.7" width="9.2" height="1.6" rx="0.8" fill="#FFC72E" fill-opacity="0.9"/>

        <!-- Front emergency hatch -->
        <rect x="15" y="29.6" width="10" height="4" rx="1.8" fill="rgba(255,255,255,0.24)" stroke="rgba(0,0,0,0.18)" stroke-width="0.5"/>

        <!-- 3D White/Silver Roof AC Pod with 3 fan vents -->
        <rect x="13.5" y="35.8" width="13" height="13" rx="3.2" fill="url(#acPod)"/>
        <rect x="16.2" y="38.2" width="7.6" height="1.9" rx="0.95" fill="#47474A"/>
        <rect x="16.2" y="41.4" width="7.6" height="1.9" rx="0.95" fill="#47474A"/>
        <rect x="16.2" y="44.6" width="7.6" height="1.9" rx="0.95" fill="#47474A"/>

        <!-- Rear emergency hatch -->
        <rect x="15" y="51" width="10" height="3.8" rx="1.8" fill="rgba(255,255,255,0.22)"/>

        <!-- Rear dark window -->
        <rect x="12.4" y="56.5" width="15.2" height="3.6" rx="1.8" fill="#1A1F29"/>

        <!-- Front LED headlights -->
        <rect x="11.6" y="13.9" width="4.4" height="2.2" rx="1.1" fill="#FFFAD1"/>
        <rect x="24" y="13.9" width="4.4" height="2.2" rx="1.1" fill="#FFFAD1"/>

        <!-- Rear glowing red brake lights -->
        <rect x="11.8" y="60.4" width="4.2" height="1.9" rx="0.95" fill="#FF3838"/>
        <rect x="24" y="60.4" width="4.2" height="1.9" rx="0.95" fill="#FF3838"/>
      </g>
    </svg>
  `
}

/**
 * Renders the 3D isometric Perm bus stop shelter (PermBusStop3DView 1:1)
 * onto an offscreen HiDPI canvas so MapLibre renders all 76 stops in WebGL at 120fps!
 */
export function renderPermBusStopCanvas(isSelected: boolean): HTMLCanvasElement {
  const scale = 3
  const canvasSide = 34
  const size = isSelected ? 29 : 22
  const canvas = document.createElement('canvas')
  canvas.width = canvasSide * scale
  canvas.height = canvasSide * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)

  const offset = (canvasSide - size) / 2
  const w = size
  const h = size
  const px = (x: number) => offset + w * x
  const py = (y: number) => offset + h * y

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.36)'
  ctx.beginPath()
  ctx.ellipse(
    offset + w * 0.5,
    offset + h * 0.87,
    w * 0.46,
    h * 0.11,
    0,
    0,
    Math.PI * 2
  )
  ctx.fill()

  ctx.save()
  ctx.shadowColor = isSelected ? 'rgba(227,30,36,0.72)' : 'rgba(0,0,0,0.30)'
  ctx.shadowBlur = isSelected ? 4 : 1.6
  ctx.shadowOffsetY = 1

  // Glass wall
  ctx.beginPath()
  ctx.moveTo(px(0.16), py(0.34))
  ctx.lineTo(px(0.8), py(0.2))
  ctx.lineTo(px(0.8), py(0.78))
  ctx.lineTo(px(0.16), py(0.9))
  ctx.closePath()
  const grad = ctx.createLinearGradient(px(0.16), py(0.2), px(0.8), py(0.9))
  grad.addColorStop(0, 'rgba(166,217,255,0.82)')
  grad.addColorStop(1, 'rgba(89,140,194,0.62)')
  ctx.fillStyle = grad
  ctx.fill()
  ctx.strokeStyle = 'rgb(46,56,71)'
  ctx.lineWidth = 1.15
  ctx.stroke()

  // Wooden bench
  ctx.beginPath()
  ctx.moveTo(px(0.24), py(0.72))
  ctx.lineTo(px(0.72), py(0.62))
  ctx.lineTo(px(0.77), py(0.67))
  ctx.lineTo(px(0.29), py(0.77))
  ctx.closePath()
  ctx.fillStyle = 'rgb(219,143,71)'
  ctx.fill()

  // 3 Metal pillars
  ctx.strokeStyle = 'rgb(41,51,66)'
  ctx.lineWidth = 1.45
  ctx.beginPath()
  ctx.moveTo(px(0.16), py(0.33))
  ctx.lineTo(px(0.16), py(0.9))
  ctx.moveTo(px(0.48), py(0.27))
  ctx.lineTo(px(0.48), py(0.84))
  ctx.moveTo(px(0.8), py(0.2))
  ctx.lineTo(px(0.8), py(0.78))
  ctx.stroke()

  // Charcoal 3D roof
  ctx.beginPath()
  ctx.moveTo(px(0.06), py(0.29))
  ctx.lineTo(px(0.78), py(0.12))
  ctx.lineTo(px(0.94), py(0.22))
  ctx.lineTo(px(0.24), py(0.39))
  ctx.closePath()
  ctx.fillStyle = 'rgb(56,66,82)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'
  ctx.lineWidth = 0.8
  ctx.stroke()

  // Perm red front fascia
  ctx.beginPath()
  ctx.moveTo(px(0.24), py(0.39))
  ctx.lineTo(px(0.94), py(0.22))
  ctx.lineTo(px(0.94), py(0.3))
  ctx.lineTo(px(0.24), py(0.47))
  ctx.closePath()
  ctx.fillStyle = '#E31E24'
  ctx.fill()

  ctx.restore()
  return canvas
}

/**
 * 1:1 SVG port of MinimalUserPersonView (Perm-red teardrop pin + minimalist person silhouette)
 */
export function createUserPinSVG(): string {
  return `
    <svg width="32" height="34" viewBox="0 0 32 34" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block">
      <defs>
        <linearGradient id="uPinRed" x1="6" y1="2" x2="26" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#F52B36"/>
          <stop offset="100%" stop-color="#B80F1A"/>
        </linearGradient>
        <clipPath id="uInnerCircle">
          <circle cx="16" cy="12.2" r="6.7"/>
        </clipPath>
      </defs>
      <ellipse cx="16" cy="30" rx="5.5" ry="2.2" fill="rgba(0,0,0,0.32)"/>
      <path d="M16 2C10.4 2 5.9 6.5 5.9 12.1C5.9 18.2 13.8 26.8 16 30C18.2 26.8 26.1 18.2 26.1 12.1C26.1 6.5 21.6 2 16 2Z"
        fill="url(#uPinRed)" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/>
      <circle cx="16" cy="12.2" r="6.7" fill="#FFFFFF"/>
      <g clip-path="url(#uInnerCircle)">
        <circle cx="16" cy="10.2" r="2.55" fill="#B80F1A"/>
        <ellipse cx="16" cy="17.3" rx="5.4" ry="3.7" fill="#B80F1A"/>
      </g>
    </svg>
  `
}
