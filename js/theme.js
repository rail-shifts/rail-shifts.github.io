// Theme management: 'light' | 'dark' | 'system'
const THEME_STORAGE_KEY = 'railshift_theme';
const LIGHT_META_COLOR = '#F3F5F9';
const DARK_META_COLOR = '#0B0F1A';

const mediaQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function getSavedThemePreference() {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    return 'system';
}

export function resolveEffectiveTheme(pref) {
    if (pref === 'light' || pref === 'dark') return pref;
    return mediaQuery && mediaQuery.matches ? 'dark' : 'light';
}

export function applyTheme(pref = getSavedThemePreference()) {
    const effective = resolveEffectiveTheme(pref);
    document.documentElement.dataset.theme = effective;

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
        metaTheme.setAttribute('content', effective === 'dark' ? DARK_META_COLOR : LIGHT_META_COLOR);
    }
    return effective;
}

// Forces iOS WebKit to repaint the status bar to the current theme color after closing overlays
export function refreshStatusBarColor() {
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (!metaTheme) return;
    const effective = resolveEffectiveTheme(getSavedThemePreference());
    const target = effective === 'dark' ? DARK_META_COLOR : LIGHT_META_COLOR;
    const nudge = effective === 'dark' ? '#0B0F1B' : '#F3F5FA';
    metaTheme.setAttribute('content', nudge);
    requestAnimationFrame(() => {
        metaTheme.setAttribute('content', target);
    });
}

export function setThemePreference(pref) {
    const clean = (pref === 'light' || pref === 'dark' || pref === 'system') ? pref : 'system';
    localStorage.setItem(THEME_STORAGE_KEY, clean);
    return applyTheme(clean);
}

export function initThemeListener(onChange) {
    applyTheme();
    if (mediaQuery) {
        const handler = () => {
            if (getSavedThemePreference() === 'system') {
                const eff = applyTheme('system');
                if (typeof onChange === 'function') onChange(eff);
            }
        };
        if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', handler);
        else if (mediaQuery.addListener) mediaQuery.addListener(handler);
    }
}
