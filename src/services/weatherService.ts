import type { WeatherInfo } from '../models/edemModels'

function mapWeather(code: number): {
  descriptionRu: string
  iconKind: WeatherInfo['iconKind']
} {
  if (code === 0) return { descriptionRu: 'Ясно', iconKind: 'sun' }
  if (code === 1 || code === 2)
    return { descriptionRu: 'Переменная облачность', iconKind: 'partly' }
  if (code === 3) return { descriptionRu: 'Пасмурно', iconKind: 'cloud' }
  if (code === 45 || code === 48) return { descriptionRu: 'Туман', iconKind: 'fog' }
  if (code >= 51 && code <= 57) return { descriptionRu: 'Морось', iconKind: 'rain' }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82))
    return { descriptionRu: 'Дождь', iconKind: 'rain' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86)
    return { descriptionRu: 'Снег', iconKind: 'snow' }
  if (code >= 95 && code <= 99) return { descriptionRu: 'Гроза', iconKind: 'storm' }
  return { descriptionRu: 'Облачно', iconKind: 'cloud' }
}

/** 1:1 port of EdemPerm's WeatherService.swift */
export async function fetchPermWeather(): Promise<WeatherInfo | null> {
  try {
    const url =
      'https://api.open-meteo.com/v1/forecast?latitude=58.15&longitude=56.34&current=temperature_2m,weather_code,wind_speed_10m&timezone=Asia%2FYekaterinburg'
    const res = await fetch(url)
    if (!res.ok) return null
    const decoded = (await res.json()) as {
      current?: {
        temperature_2m?: number
        weather_code?: number
        wind_speed_10m?: number
      }
    }
    const cur = decoded.current
    if (!cur || typeof cur.temperature_2m !== 'number') return null
    const mapped = mapWeather(cur.weather_code ?? 3)
    return {
      temperatureC: Math.round(cur.temperature_2m),
      windKmh: Math.round(cur.wind_speed_10m ?? 0),
      weatherCode: cur.weather_code ?? 3,
      descriptionRu: mapped.descriptionRu,
      iconKind: mapped.iconKind,
      cityName: 'Пермь / Полазна',
    }
  } catch {
    return null
  }
}

export function formatWeatherTemp(tempC: number): string {
  return tempC > 0 ? `+${tempC}°` : `${tempC}°`
}
