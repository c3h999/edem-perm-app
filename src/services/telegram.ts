interface TelegramWebApp {
  initData?: string
  colorScheme?: 'light' | 'dark'
  platform?: string
  ready: () => void
  expand: () => void
  disableVerticalSwipes?: () => void
  setHeaderColor?: (color: string) => void
  setBackgroundColor?: (color: string) => void
  openLink?: (url: string) => void
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void
    selectionChanged: () => void
  }
  BackButton?: {
    show: () => void
    hide: () => void
    onClick: (cb: () => void) => void
    offClick: (cb: () => void) => void
  }
  onEvent?: (event: string, cb: () => void) => void
  offEvent?: (event: string, cb: () => void) => void
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp
    }
  }
}

export function getTelegram(): TelegramWebApp | null {
  return window.Telegram?.WebApp ?? null
}

export function initTelegram(isDark: boolean): void {
  const tg = getTelegram()
  if (!tg) return
  try {
    tg.ready()
    tg.expand()
    // Prevents accidental Mini App collapse when panning map or dragging Liquid Glass pills
    tg.disableVerticalSwipes?.()
    syncTelegramChrome(isDark)
  } catch {
    // noop
  }
}

export function syncTelegramChrome(isDark: boolean): void {
  const tg = getTelegram()
  if (!tg) return
  const color = isDark ? '#000000' : '#F2F2F7'
  try {
    tg.setHeaderColor?.(color)
    tg.setBackgroundColor?.(color)
  } catch {
    // noop
  }
}

export function hapticSoft(): void {
  try {
    getTelegram()?.HapticFeedback?.impactOccurred('soft')
  } catch {
    try {
      getTelegram()?.HapticFeedback?.impactOccurred('light')
    } catch {
      // noop
    }
  }
}

export function hapticSelection(): void {
  try {
    getTelegram()?.HapticFeedback?.selectionChanged()
  } catch {
    // noop
  }
}

export function openExternal(url: string): void {
  const tg = getTelegram()
  if (tg && tg.initData && tg.openLink) {
    try {
      tg.openLink(url)
      return
    } catch {
      // fallback
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return { ...fallback, ...(JSON.parse(raw) as Partial<T>) }
  } catch {
    // noop
  }
  return fallback
}

export function writeStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // noop
  }
}
