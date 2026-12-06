import { alpha, createTheme } from '@mui/material/styles';

/**
 * Charte Université Badji Mokhtar Annaba — couleurs tirées du logo :
 * rouge #E33D29 et vert #00A834 sur fond blanc. Les teintes « texte » sont assombries pour
 * respecter le contraste WCAG AA (≥ 4,5:1 sur blanc) ; les teintes vives restent pour les accents.
 * Le vert très foncé sert de couleur institutionnelle (barre latérale, boutons principaux).
 */
export const brand = {
  red: '#C8321F',
  redBright: '#E33D29',
  redDark: '#9A2416',
  redSoft: '#FDF1EF',
  green: '#007A2F',
  greenBright: '#00A834',
  greenDark: '#005A23',
  greenSoft: '#EDF8F0',
  // Couleur institutionnelle (anciennement « navy ») : vert profond dérivé du logo.
  navy: '#0E3B24',
  navyDeep: '#082615',
  navyMid: '#1C5A38',
  azure: '#026AA2',
  azureDark: '#014A70',
  azureSoft: '#F0F9FF',
  amber: '#B45309',
  amberSoft: '#FFFBEB',
  danger: '#B52C1B',
  dangerSoft: '#FDF1EF',
  ink: '#111A14',
  textSecondary: '#3D4A42',
  border: '#D6DED8',
  borderStrong: '#9DADA2',
  canvas: '#F5F7F5',
  paper: '#FFFFFF',
  muted: '#68756C',
};

const DISPLAY = '"Source Serif 4", Georgia, "Times New Roman", serif';
const BODY = '"Inter", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif';

export const fonts = { display: DISPLAY, body: BODY };

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: brand.navy,
      light: brand.navyMid,
      dark: brand.navyDeep,
      contrastText: '#ffffff',
    },
    // Secondaire = vert du logo. Le rouge est réservé aux actions destructrices ou négatives
    // (supprimer, refuser, absent, annuler) via la couleur « error ».
    secondary: {
      main: brand.green,
      light: brand.greenBright,
      dark: brand.greenDark,
      contrastText: '#ffffff',
    },
    success: { main: brand.green, dark: brand.greenDark, light: brand.greenBright },
    warning: { main: brand.amber, light: '#C97A1E', dark: '#8A3F07' },
    error: { main: brand.danger, dark: brand.redDark, light: brand.redBright },
    info: { main: brand.azure, dark: brand.azureDark, light: '#3D87A8' },
    background: { default: brand.canvas, paper: brand.paper },
    text: { primary: brand.ink, secondary: brand.textSecondary, disabled: brand.muted },
    divider: brand.border,
  },
  typography: {
    fontFamily: BODY,
    h1: {
      fontFamily: DISPLAY,
      fontSize: 'clamp(1.65rem, 1.4rem + 0.8vw, 2rem)',
      fontWeight: 600,
      letterSpacing: '-0.015em',
      lineHeight: 1.16,
    },
    h2: {
      fontFamily: DISPLAY,
      fontSize: '1.28rem',
      fontWeight: 600,
      letterSpacing: '-0.01em',
      lineHeight: 1.25,
    },
    h3: {
      fontFamily: DISPLAY,
      fontSize: '1.02rem',
      fontWeight: 600,
      letterSpacing: 0,
      lineHeight: 1.35,
    },
    h4: { fontFamily: DISPLAY, fontSize: '0.96rem', fontWeight: 600 },
    subtitle1: { fontWeight: 600, letterSpacing: 0 },
    body1: { lineHeight: 1.6 },
    body2: { lineHeight: 1.55 },
    button: { textTransform: 'none', fontWeight: 600, letterSpacing: 0 },
    overline: {
      fontWeight: 700,
      letterSpacing: '0.07em',
      fontSize: '0.68rem',
      lineHeight: 1.4,
    },
    caption: { letterSpacing: '0.005em' },
  },
  shape: { borderRadius: 8 },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: {
          WebkitFontSmoothing: 'antialiased',
          MozOsxFontSmoothing: 'grayscale',
          scrollBehavior: 'smooth',
        },
        body: {
          backgroundColor: brand.canvas,
          color: brand.ink,
        },
        '::selection': { backgroundColor: alpha(brand.greenBright, 0.2) },
        '::-webkit-scrollbar': { width: 8, height: 8 },
        '::-webkit-scrollbar-track': { background: 'transparent' },
        '::-webkit-scrollbar-thumb': {
          backgroundColor: '#CBD5E1',
          borderRadius: 4,
          border: '2px solid transparent',
          backgroundClip: 'content-box',
        },
        '::-webkit-scrollbar-thumb:hover': { backgroundColor: '#94A3B8' },
        '.no-scrollbar': {
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {
            animationDuration: '0.01ms !important',
            animationIterationCount: '1 !important',
            transitionDuration: '0.01ms !important',
            scrollBehavior: 'auto !important',
          },
        },
      },
    },
    MuiAppBar: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          backgroundColor: '#FFFFFF',
          color: brand.ink,
          boxShadow: 'none',
          borderBottom: `1px solid ${brand.border}`,
        },
      },
    },
    MuiToolbar: {
      styleOverrides: {
        root: {
          minHeight: 64,
          '@media (min-width: 0px)': { minHeight: 64 },
        },
      },
    },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          border: `1px solid ${brand.border}`,
          borderRadius: 8,
          boxShadow: 'none',
        },
      },
    },
    MuiCardContent: {
      styleOverrides: {
        root: { padding: 20, '&:last-child': { paddingBottom: 20 } },
      },
    },
    MuiPaper: {
      styleOverrides: {
        rounded: { borderRadius: 8 },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 8,
          paddingInline: 16,
          minHeight: 38,
          fontWeight: 600,
          textTransform: 'none',
          transition: 'background-color 120ms ease, border-color 120ms ease',
          '&:focus-visible': {
            outline: `2px solid ${alpha(brand.azure, 0.7)}`,
            outlineOffset: 2,
          },
          '&.Mui-disabled': {
            color: alpha(brand.navy, 0.38),
            borderColor: alpha(brand.navy, 0.14),
            boxShadow: 'none',
          },
          '&.Mui-disabled.MuiButton-contained': {
            background: alpha(brand.navy, 0.08),
          },
        },
        sizeSmall: { minHeight: 32, paddingInline: 12, borderRadius: 8 },
        containedPrimary: {
          backgroundColor: brand.navy,
          color: '#ffffff',
          boxShadow: 'none',
          '&:hover': {
            backgroundColor: brand.navyMid,
            boxShadow: 'none',
          },
        },
        containedSecondary: {
          backgroundColor: brand.green,
          color: '#ffffff',
          boxShadow: 'none',
          '&:hover': {
            backgroundColor: brand.greenDark,
            boxShadow: 'none',
          },
        },
        outlinedPrimary: {
          borderColor: brand.border,
          color: brand.navy,
          '&:hover': {
            borderColor: brand.navy,
            backgroundColor: alpha(brand.navy, 0.04),
          },
        },
        outlinedSecondary: {
          borderColor: alpha(brand.green, 0.35),
          color: brand.greenDark,
          '&:hover': {
            borderColor: brand.green,
            backgroundColor: alpha(brand.green, 0.05),
          },
        },
        text: { paddingInline: 10 },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          paddingInline: 14,
          borderRadius: 8,
          borderColor: brand.border,
          color: brand.textSecondary,
          '&.Mui-selected': {
            backgroundColor: alpha(brand.navy, 0.08),
            color: brand.navy,
            borderColor: brand.borderStrong,
            '&:hover': { backgroundColor: alpha(brand.navy, 0.12) },
          },
        },
      },
    },
    MuiToggleButtonGroup: {
      styleOverrides: {
        root: { backgroundColor: '#fff', borderRadius: 8 },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 600, borderRadius: 4 },
        sizeSmall: { height: 24 },
      },
    },
    MuiTabs: {
      styleOverrides: {
        indicator: { height: 2, borderRadius: 2, backgroundColor: brand.navy },
        root: { minHeight: 44 },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 700,
          fontSize: '0.88rem',
          minHeight: 44,
          '&.Mui-selected': { color: brand.navy },
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 10,
          border: `1px solid ${brand.border}`,
          boxShadow: '0 16px 40px rgba(15, 29, 50, 0.16)',
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          fontFamily: DISPLAY,
          fontWeight: 600,
          paddingBottom: 12,
          paddingInline: 24,
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: { borderRadius: 8, alignItems: 'center' },
        message: { fontWeight: 500 },
      },
    },
    MuiTextField: {
      defaultProps: { variant: 'outlined' },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          backgroundColor: '#fff',
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: brand.borderStrong },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderWidth: 1.5, borderColor: brand.navy },
        },
        notchedOutline: { borderColor: brand.border },
      },
    },
    MuiTooltip: {
      defaultProps: { arrow: true },
      styleOverrides: {
        tooltip: {
          backgroundColor: brand.navyDeep,
          fontSize: 12,
          fontWeight: 500,
          padding: '6px 10px',
          borderRadius: 6,
        },
        arrow: { color: brand.navyDeep },
      },
    },
    MuiDivider: {
      styleOverrides: { root: { borderColor: brand.border } },
    },
    MuiListItemButton: {
      styleOverrides: {
        root: {
          borderRadius: 6,
          // Sélection neutre sur fond clair (menus, listes) ; la barre latérale a son propre style.
          '&.Mui-selected': {
            backgroundColor: alpha(brand.ink, 0.06),
            color: brand.ink,
            '& .MuiListItemIcon-root': { color: brand.ink },
            '&:hover': { backgroundColor: alpha(brand.ink, 0.09) },
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        head: {
          backgroundColor: '#F1F4F8',
          color: brand.navy,
          fontWeight: 600,
          fontSize: '0.74rem',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          borderBottom: `1px solid ${brand.border}`,
          whiteSpace: 'nowrap',
        },
        root: { borderColor: brand.border },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          borderRadius: 8,
          border: `1px solid ${brand.border}`,
          boxShadow: '0 12px 30px rgba(15, 29, 50, 0.12)',
          marginTop: 4,
        },
      },
    },
    MuiAccordion: {
      styleOverrides: {
        root: {
          border: `1px solid ${brand.border}`,
          borderRadius: '8px !important',
          boxShadow: 'none',
          '&::before': { display: 'none' },
        },
      },
    },
    MuiAccordionSummary: {
      styleOverrides: { root: { minHeight: 48 } },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: { borderRadius: 999, backgroundColor: alpha(brand.navy, 0.08) },
        bar: { borderRadius: 999 },
      },
    },
    MuiAvatar: {
      styleOverrides: { root: { fontWeight: 600, borderRadius: 8 } },
    },
    MuiBadge: {
      styleOverrides: {
        badge: { fontWeight: 600, border: '2px solid #fff' },
      },
    },
  },
});
