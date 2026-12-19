/**
 * Feature: Persistent Light / Dark Theme Controller (`lib/theme.ts`)
 * Use Cases:
 * - Persists user theme preference (`light` | `dark`) in `localStorage`.
 * - Drives `[data-theme="dark"]` CSS tokens & Liquid Frosted Glass surfaces across the entire app.
 */
export type MunimTheme = 'light' | 'dark';

const STORAGE_KEY = 'munim_theme';

export function getInitialTheme(): MunimTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access errors in restricted webviews
  }
  return 'light';
}

export function applyTheme(theme: MunimTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'dark' ? '#070A08' : '#14532D');
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Ignore storage access errors
  }
}
