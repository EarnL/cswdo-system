import React, { createContext, useContext, useLayoutEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Chart } from 'chart.js';

const ThemeContext = createContext(null);
export const themeKey = () => `cswdo:theme:${localStorage.getItem('access') ? localStorage.getItem('username') || 'guest' : 'guest'}`;
const readTheme = () => {
  try { return localStorage.getItem(themeKey()) === 'dark' ? 'dark' : 'light'; }
  catch { return 'light'; }
};

// Retain each chart's own light palette, including charts with custom options.
const chartColors = new WeakMap();
Chart.register({
  id: 'cswdoTheme',
  beforeUpdate(chart) {
    const dark = document.documentElement.dataset.theme === 'dark';
    if (!dark) {
      (chartColors.get(chart) || []).forEach(([object, key, value]) => { object[key] = value; });
      chartColors.delete(chart);
      return;
    }
    if (chartColors.has(chart)) return;
    const saved = [];
    const set = (object, key, value) => {
      if (!object) return;
      saved.push([object, key, object[key]]);
      object[key] = value;
    };
    Object.values(chart.options.scales || {}).forEach((scale) => {
      set(scale.ticks, 'color', '#b8c7da');
      set(scale.title, 'color', '#dce5f1');
      set(scale.grid, 'color', 'rgba(148,163,184,0.16)');
      set(scale.border, 'color', '#34445c');
    });
    set(chart.options.plugins?.legend?.labels, 'color', '#dce5f1');
    set(chart.options.plugins?.title, 'color', '#dce5f1');
    chartColors.set(chart, saved);
  },
});

export function ThemeProvider({ children }) {
  const { pathname } = useLocation();
  const [theme, setTheme] = useState(readTheme);
  useLayoutEffect(() => {
    const sync = () => setTheme(readTheme());
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('cswdo-account-change', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('cswdo-account-change', sync);
    };
  }, [pathname]);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#101827' : '#0f2a6b');
    Object.values(Chart.instances).forEach((chart) => chart.update('none'));
  }, [theme]);
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(themeKey(), next); } catch { /* Switching still works with storage disabled. */ }
    setTheme(next);
  };
  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>;
}

export default function ThemeToggle() {
  const { theme, toggleTheme } = useContext(ThemeContext);
  return (
    <button type="button" role="switch" aria-checked={theme === 'dark'} aria-label="Dark mode"
      title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`} onClick={toggleTheme} className="theme-toggle">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        {theme === 'dark' ? <path d="M20.9 13a9 9 0 0 1-9.9-9.9A9 9 0 1 0 20.9 13Z" /> : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>}
      </svg>
      <span className="theme-toggle-label">Dark mode</span>
      <span className="theme-toggle-track" aria-hidden="true"><span /></span>
    </button>
  );
}
