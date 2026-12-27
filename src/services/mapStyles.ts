import type { StyleSpecification } from 'maplibre-gl'
import type { MapStyleOption } from '../models/edemModels'

const LIBERTY_URL = 'https://tiles.openfreemap.org/styles/liberty'

let cachedLibertyLight: StyleSpecification | null = null
let cachedLibertyDark: StyleSpecification | null = null

/**
 * Forces crisp Russian labels (name:ru -> name) everywhere on OpenFreeMap vector tiles
 * so Perm, Polazna, Dobryanka, Kama River & streets are ALWAYS in clean Russian.
 */
function preferRussianLabels(layer: Record<string, unknown>): void {
  const layout = layer.layout as Record<string, unknown> | undefined
  if (!layout || !layout['text-field']) return
  const tf = JSON.stringify(layout['text-field'])
  if (tf.includes('name')) {
    layout['text-field'] = [
      'coalesce',
      ['get', 'name:ru'],
      ['get', 'name'],
      ['get', 'name:latin'],
    ]
  }
}

/**
 * Transforms OpenFreeMap Liberty into a sleek Apple-Maps-Dark palette
 * with 100% Russian labels (no English Carto void!).
 */
function transformToAppleDark(base: StyleSpecification): StyleSpecification {
  const clone = structuredClone(base) as StyleSpecification
  clone.layers = clone.layers.map(rawLayer => {
    const layer = rawLayer as unknown as Record<string, unknown>
    const id = String(layer.id || '')
    const type = String(layer.type || '')
    const paint = (layer.paint ?? {}) as Record<string, unknown>
    layer.paint = paint

    preferRussianLabels(layer)

    if (type === 'background') {
      paint['background-color'] = '#1b1f27'
    } else if (/water|ocean|river|lake/i.test(id)) {
      if (type === 'fill') paint['fill-color'] = '#13263d'
      if (type === 'line') paint['line-color'] = '#16304d'
      if (type === 'symbol') {
        paint['text-color'] = '#7eb6e6'
        paint['text-halo-color'] = '#0d1a2a'
      }
    } else if (/park|wood|forest|grass|green|meadow|wetland|scrub|landcover|landuse/i.test(id)) {
      if (type === 'fill') {
        paint['fill-color'] = /residential|urban|industrial|commercial/i.test(id)
          ? '#202631'
          : '#1b2621'
        if ('fill-opacity' in paint) paint['fill-opacity'] = 0.65
        if ('fill-outline-color' in paint) paint['fill-outline-color'] = 'rgba(0,0,0,0)'
      } else if (type === 'line') {
        paint['line-opacity'] = 0
      }
    } else if (/building/i.test(id)) {
      if (type === 'fill') {
        paint['fill-color'] = '#262d3a'
        paint['fill-outline-color'] = '#313a4b'
      } else if (type === 'fill-extrusion') {
        paint['fill-extrusion-color'] = '#262d3a'
        paint['fill-extrusion-opacity'] = 0.85
      }
    } else if (/boundary|admin/i.test(id)) {
      if (type === 'line') paint['line-color'] = '#3d4758'
    } else if (/road|highway|street|bridge|tunnel|path|track|rail|motorway|trunk|primary|secondary|tertiary/i.test(id)) {
      if (type === 'line') {
        if (/casing|outline/i.test(id)) {
          paint['line-color'] = '#12161e'
        } else if (/motorway|trunk/i.test(id)) {
          paint['line-color'] = '#4b5c78'
        } else if (/primary|secondary/i.test(id)) {
          paint['line-color'] = '#3e4a5e'
        } else if (/rail/i.test(id)) {
          paint['line-color'] = '#3a4252'
        } else {
          paint['line-color'] = '#2d3646'
        }
      }
    } else if (type === 'fill') {
      paint['fill-color'] = '#212733'
    }

    if (type === 'symbol') {
      if (!/water/i.test(id)) {
        paint['text-color'] = /city|town|place|capital/i.test(id)
          ? '#f1f5f9'
          : '#cbd5e1'
        paint['text-halo-color'] = '#12161f'
        paint['text-halo-width'] = 1.4
      }
    }

    return layer as unknown as StyleSpecification['layers'][number]
  })

  return clone
}

function buildHybridStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      'esri-imagery': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 18,
      },
      'osm-labels': {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 19,
      },
    },
    layers: [
      {
        id: 'esri-satellite',
        type: 'raster',
        source: 'esri-imagery',
      },
      {
        id: 'hybrid-roads-tint',
        type: 'raster',
        source: 'osm-labels',
        paint: {
          'raster-opacity': 0.24,
          'raster-contrast': 0.3,
          'raster-saturation': -0.35,
        },
      },
    ],
  }
}

export async function getMapStyleSpec(
  option: MapStyleOption
): Promise<StyleSpecification | string> {
  if (option === 'hybrid') {
    return buildHybridStyle()
  }

  try {
    if (!cachedLibertyLight) {
      const res = await fetch(LIBERTY_URL)
      if (!res.ok) throw new Error(`Style HTTP ${res.status}`)
      const json = (await res.json()) as StyleSpecification
      // Force Russian labels on light map too
      const light = structuredClone(json)
      for (const rawLayer of light.layers) {
        preferRussianLabels(rawLayer as unknown as Record<string, unknown>)
      }
      cachedLibertyLight = light
      cachedLibertyDark = transformToAppleDark(json)
    }
    return option === 'dark' ? cachedLibertyDark! : cachedLibertyLight!
  } catch {
    // Fallback raster OSM if OpenFreeMap is ever unreachable
    return {
      version: 8,
      sources: {
        osm: {
          type: 'raster',
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          tileSize: 256,
        },
      },
      layers: [
        {
          id: 'osm-fallback',
          type: 'raster',
          source: 'osm',
          paint:
            option === 'dark'
              ? {
                  'raster-brightness-max': 0.55,
                  'raster-contrast': 0.2,
                  'raster-saturation': -0.5,
                }
              : {},
        },
      ],
    }
  }
}
