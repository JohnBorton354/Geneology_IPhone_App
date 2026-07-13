export type ThemeName = 'default' | 'dark' | 'nature';

export interface ThemeColors {
  /** Screen root background. */
  background: string;
  /** Card / row background. */
  surface: string;
  /** Search bars, chips, and other secondary surfaces. */
  surfaceAlt: string;
  /** Accent color for buttons, links, active states. */
  primary: string;
  /** Text color used on top of a primary-colored surface. */
  primaryText: string;
  text: string;
  textSecondary: string;
  border: string;
  danger: string;
  avatar: string;
  globeOceanStart: string;
  globeOceanEnd: string;
  globeBorder: string;
  globeGrid: string;
  globeLand: string;
  globeCountryBorder: string;
  globeStateBorder: string;
  globeLabelText: string;
  globeLabelHalo: string;
  pin: string;
  lineageLine: string;
}

export const THEME_LABELS: Record<ThemeName, string> = {
  default: 'Default',
  dark: 'Dark Mode',
  nature: 'Nature',
};

export const THEMES: Record<ThemeName, ThemeColors> = {
  default: {
    background: '#F2F2F7',
    surface: '#FFFFFF',
    surfaceAlt: '#F0F0F3',
    primary: '#3478F6',
    primaryText: '#FFFFFF',
    text: '#1C1C1E',
    textSecondary: '#666666',
    border: '#DDDDDD',
    danger: '#FF3B30',
    avatar: '#3478F6',
    globeOceanStart: '#6FA8DC',
    globeOceanEnd: '#1B4F72',
    globeBorder: '#0B2E4F',
    globeGrid: '#BFE0F5',
    globeLand: '#9DC183',
    globeCountryBorder: '#5C7A4A',
    globeStateBorder: '#8A9A6B',
    globeLabelText: '#1C1C1E',
    globeLabelHalo: '#FFFFFF',
    pin: '#FF6B4A',
    lineageLine: '#FFD166',
  },
  dark: {
    background: '#121212',
    surface: '#1E1E1E',
    surfaceAlt: '#2A2A2C',
    primary: '#0A84FF',
    primaryText: '#FFFFFF',
    text: '#F2F2F7',
    textSecondary: '#A0A0A5',
    border: '#333336',
    danger: '#FF453A',
    avatar: '#0A84FF',
    globeOceanStart: '#2C3E50',
    globeOceanEnd: '#0B1420',
    globeBorder: '#000000',
    globeGrid: '#4A6572',
    globeLand: '#3E4A3E',
    globeCountryBorder: '#6B7A5A',
    globeStateBorder: '#556452',
    globeLabelText: '#F2F2F7',
    globeLabelHalo: '#000000',
    pin: '#FF8A65',
    lineageLine: '#FFD166',
  },
  nature: {
    background: '#F1F5EC',
    surface: '#FFFFFF',
    surfaceAlt: '#E4EEDD',
    primary: '#4C7A3D',
    primaryText: '#FFFFFF',
    text: '#26331F',
    textSecondary: '#6B7E5F',
    border: '#CFE0C3',
    danger: '#B3452C',
    avatar: '#4C7A3D',
    globeOceanStart: '#8FBF7F',
    globeOceanEnd: '#2E4B23',
    globeBorder: '#1D3216',
    globeGrid: '#C9E0BB',
    globeLand: '#C9A66B',
    globeCountryBorder: '#8B6B3D',
    globeStateBorder: '#A98A5C',
    globeLabelText: '#26331F',
    globeLabelHalo: '#F1F5EC',
    pin: '#D97B3F',
    lineageLine: '#E8B94A',
  },
};

export const DEFAULT_THEME: ThemeName = 'default';

/** Categorical, theme-independent palette for generation-coded UI (map pins
 *  and their legend) — fixed hues rather than a per-theme color so a given
 *  generation always reads as the same color regardless of the active
 *  theme. Cycles via modulo for trees deeper than the palette. */
export const GENERATION_COLORS = [
  '#E63946',
  '#F4A261',
  '#E9C46A',
  '#2A9D8F',
  '#457B9D',
  '#8E44AD',
  '#D62894',
  '#6B8E23',
];

export function colorForGeneration(generation: number): string {
  const index = ((generation % GENERATION_COLORS.length) + GENERATION_COLORS.length) % GENERATION_COLORS.length;
  return GENERATION_COLORS[index];
}
