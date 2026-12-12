/**
 * Satu sumber Design System untuk identitas visual konsisten antara
 * WebGIS (webgiskemitir) dan aplikasi Android (appgiskemitir).
 * Disajikan melalui GET /api/v1/map-config (data.designTokens). Setiap kali diubah, salin hasilnya ke
 * src/design-tokens.json di webgiskemitir & appgiskemitir (keduanya mengimpor salinan lokal itu).
 */
export const DESIGN_TOKENS = Object.freeze({
  brand: Object.freeze({
    appName: 'Kemitir Tangguh Bencana',
    primary: '#055D2F',
    primaryDark: '#083A26',
    primaryLight: '#DDEDDC',
    secondary: '#C1B26E',
    secondaryLight: '#E9DFAE',
    surface: '#FDFCF6',
    background: '#FBF8EF',
    textPrimary: '#10271B',
    textSecondary: '#405648',
    border: '#D8D9C7',
  }),
  dark: Object.freeze({
    primary: '#5CD68D',
    primaryDark: '#0B2919',
    primaryLight: '#1B3B29',
    secondary: '#E5D58E',
    secondaryLight: '#E5D58E',
    surface: '#132119',
    background: '#0C1611',
    textPrimary: '#ECF4EE',
    textSecondary: '#A7BDB0',
    border: '#263D30',
  }),
  droughtSeverity: Object.freeze({
    normal: '#16A34A',
    waspada: '#EAB308',
    siaga: '#F97316',
    awas: '#DC2626',
  }),
  hazardClass: Object.freeze({
    rendah: '#22C55E',
    sedang: '#FACC15',
    tinggi: '#EF4444',
    noData: '#94A3B8',
  }),
  priorityClass: Object.freeze({
    p1: '#B91C1C',
    p2: '#EA580C',
    p3: '#CA8A04',
    p4: '#15803D',
  }),
  validationStatus: Object.freeze({
    menunggu_validasi: '#64748B',
    valid: '#16A34A',
    perlu_revisi: '#D97706',
    ditolak: '#DC2626',
  }),
  waterCondition: Object.freeze({
    baik: '#0284C7',
    berkurang: '#EAB308',
    kering: '#EA580C',
    rusak: '#DC2626',
  }),
  typography: Object.freeze({
    fontFamily: 'Plus Jakarta Sans, Inter, sans-serif',
    monoFontFamily: 'JetBrains Mono, monospace',
  }),
})

export type DesignTokens = typeof DESIGN_TOKENS
