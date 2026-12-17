import type { ThemeId } from './app.config';

const HEX = /^#[0-9a-f]{6}$/i;

function mix(hex: string, target: string, amount: number) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = [p(hex), p(target)];
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, '0')).join('')}`;
}

const DARK_BRAND_ACCENT = '#d4af6a';

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Applies the theme and tenant brand colour to the document root. */
export function applyTheme(themeId: ThemeId, primaryColor?: string | null) {
  const root = document.documentElement;
  root.dataset.theme = themeId;
  if (primaryColor && HEX.test(primaryColor)) {
    const dark = themeId === 'noir';
    root.style.setProperty('--brand', primaryColor);
    root.style.setProperty('--ring', primaryColor);
    root.style.setProperty('--brand-ink', dark ? mix(primaryColor, '#ffffff', 0.25) : mix(primaryColor, '#000000', 0.22));
    root.style.setProperty('--brand-soft', dark ? mix(primaryColor, '#121110', 0.82) : mix(primaryColor, '#ffffff', 0.84));
    // A deep brand colour (maroon, emerald, navy…) needs light text on it and a warm gold accent on dark surfaces.
    if (luminance(primaryColor) < 0.18) {
      root.style.setProperty('--on-brand', '#ffffff');
      root.style.setProperty('--brand-on-night', DARK_BRAND_ACCENT);
    } else {
      root.style.removeProperty('--on-brand');
      root.style.removeProperty('--brand-on-night');
    }
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', themeId === 'noir' ? '#121110' : themeId === 'rose' ? '#FBF6F4' : '#FAF7F2');
}
