import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Sun,
} from 'lucide-react'
import type { WeatherInfo } from '../models/edemModels'

export function WeatherIcon({
  kind,
  size = 15,
}: {
  kind: WeatherInfo['iconKind']
  size?: number
}) {
  switch (kind) {
    case 'sun':
      return <Sun size={size} color="#FACC15" fill="#FACC15" />
    case 'partly':
      return <CloudSun size={size} color="#FBBF24" />
    case 'fog':
      return <CloudFog size={size} color="#CBD5E1" />
    case 'rain':
      return <CloudRain size={size} color="#60A5FA" />
    case 'snow':
      return <CloudSnow size={size} color="#93C5FD" />
    case 'storm':
      return <CloudLightning size={size} color="#FDE047" />
    default:
      return <Cloud size={size} color="#E2E8F0" fill="#E2E8F0" />
  }
}
