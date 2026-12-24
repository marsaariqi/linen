export type BuiltinThemeId =
  | 'light'
  | 'catppuccin-latte'
  | 'solarized-light'
  | 'everforest-light'
  | 'dark'
  | 'cat'
  | 'tokyo-night'
  | 'catppuccin-mocha'
  | 'vesper'
  | 'nord'
  | 'everforest-dark'
  | 'gruvbox-dark'
  | 'dracula'

export type ThemeSetting = 'system' | BuiltinThemeId

export interface ThemeDefinition {
  id: BuiltinThemeId
  label: string
  mode: 'light' | 'dark'
  swatches: [bg: string, surface: string, accent: string]
}

export const THEMES: readonly ThemeDefinition[] = [
  // Light Themes
  {
    id: 'light',
    label: 'Light',
    mode: 'light',
    swatches: ['#ffffff', '#f4f4f5', '#18181b'],
  },
  {
    id: 'catppuccin-latte',
    label: 'Catppuccin Latte',
    mode: 'light',
    swatches: ['#eff1f5', '#e6e9ef', '#8839ef'],
  },
  {
    id: 'solarized-light',
    label: 'Solarized Light',
    mode: 'light',
    swatches: ['#fdf6e3', '#eee8d5', '#268bd2'],
  },
  {
    id: 'everforest-light',
    label: 'Everforest Light',
    mode: 'light',
    swatches: ['#fdf6e3', '#f4f0d9', '#8da101'],
  },
  // Dark Themes
  {
    id: 'dark',
    label: 'Dark',
    mode: 'dark',
    swatches: ['#09090b', '#18181b', '#fafafa'],
  },
  {
    id: 'cat',
    label: 'Cat',
    mode: 'dark',
    swatches: ['#100e12', '#1b171f', '#e879a0'],
  },
  {
    id: 'tokyo-night',
    label: 'Tokyo Night',
    mode: 'dark',
    swatches: ['#1a1b26', '#24283b', '#7aa2f7'],
  },
  {
    id: 'catppuccin-mocha',
    label: 'Catppuccin Mocha',
    mode: 'dark',
    swatches: ['#1e1e2e', '#313244', '#cba6f7'],
  },
  {
    id: 'vesper',
    label: 'Vesper',
    mode: 'dark',
    swatches: ['#101010', '#1c1c1c', '#ffc799'],
  },
  {
    id: 'nord',
    label: 'Nord',
    mode: 'dark',
    swatches: ['#2e3440', '#3b4252', '#88c0d0'],
  },
  {
    id: 'everforest-dark',
    label: 'Everforest Dark',
    mode: 'dark',
    swatches: ['#2d353b', '#343f44', '#a7c080'],
  },
  {
    id: 'gruvbox-dark',
    label: 'Gruvbox Material',
    mode: 'dark',
    swatches: ['#282828', '#32302f', '#e78a4e'],
  },
  {
    id: 'dracula',
    label: 'Dracula',
    mode: 'dark',
    swatches: ['#282a36', '#343746', '#bd93f9'],
  },
] as const

const THEME_MAP = new Map<string, ThemeDefinition>(THEMES.map(t => [t.id, t]))

export function resolveTheme(setting: ThemeSetting, osDark: boolean): ThemeDefinition {
  if (setting === 'system') {
    return THEME_MAP.get(osDark ? 'dark' : 'light')!
  }
  return THEME_MAP.get(setting) ?? THEME_MAP.get(osDark ? 'dark' : 'light')!
}

export function isValidThemeSetting(value: unknown): value is ThemeSetting {
  return value === 'system' || (typeof value === 'string' && THEME_MAP.has(value))
}
