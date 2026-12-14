import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { ThemeProvider } from "@botiverse/raft-ui";
import { AppThemeContext } from "../hooks/useAppTheme";
import {
  DEVICE_THEME_STORAGE_KEY,
  readDeviceThemePreferences,
  writeDeviceThemePreferences,
} from "./appThemeCache";
import {
  APP_THEME_PRESET_STORAGE_KEY_PREFIX,
  APP_THEME_STORAGE_KEY,
  DEFAULT_APP_THEME_PREFERENCES,
  isAppAppearanceMode,
  isAppColorPalette,
  resolveAppThemeMode,
} from "./appTheme";
import type {
  AppAppearanceMode,
  AppColorPalette,
  AppResolvedMode,
  AppThemePreferences,
} from "./appTheme";
import { appThemeChromeColor } from "./appThemeChrome";

// RUI reads matchMedia even when an explicit mode is supplied. Keep the
// provider usable in non-browser test/SSR harnesses that do not install it.
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => true,
  })) as typeof window.matchMedia;
}

function subscribeSystemMode(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

function getSystemMode(): AppResolvedMode {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function syncRootTheme(mode: AppResolvedMode, palette: AppColorPalette): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("light", mode === "light");
  root.classList.toggle("dark", mode === "dark");
  root.classList.toggle("solarized", palette === "solarized");
  root.style.colorScheme = mode;
  // Keep the tab icon in sync with this device's palette, including other tabs.
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((icon) => {
    icon.media = (icon.id === "solarized-favicon") === (palette === "solarized") ? "all" : "not all";
  });
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = appThemeChromeColor(mode, palette);
}

function isDeviceThemeStorageKey(key: string | null): boolean {
  return key === DEVICE_THEME_STORAGE_KEY
    || key === APP_THEME_STORAGE_KEY
    || (key?.startsWith(APP_THEME_PRESET_STORAGE_KEY_PREFIX) ?? false);
}

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferenceState] = useState<AppThemePreferences>(
    () => readDeviceThemePreferences(),
  );
  const systemMode = useSyncExternalStore<AppResolvedMode>(
    subscribeSystemMode,
    getSystemMode,
    () => "light",
  );
  const resolvedMode = resolveAppThemeMode(preferences, systemMode);
  const palette = preferences.palette ?? "raft";

  useLayoutEffect(() => {
    syncRootTheme(resolvedMode, palette);
  }, [resolvedMode, palette]);

  // Another tab changed the appearance: follow it.
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isDeviceThemeStorageKey(event.key)) return;
      setPreferenceState(readDeviceThemePreferences());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const setMode = useCallback((mode: AppAppearanceMode) => {
    if (!isAppAppearanceMode(mode)) return;
    const next = { ...preferences, mode };
    setPreferenceState(next);
    writeDeviceThemePreferences(next);
  }, [preferences]);

  const setPalette = useCallback((palette: AppColorPalette) => {
    if (!isAppColorPalette(palette)) return;
    const next: AppThemePreferences = { mode: preferences.mode, ...(palette === "solarized" ? { palette } : {}) };
    setPreferenceState(next);
    writeDeviceThemePreferences(next);
  }, [preferences.mode]);

  const contextValue = useMemo(() => ({
    preferences,
    mode: preferences.mode,
    resolvedMode,
    setMode,
    palette,
    setPalette,
  }), [preferences, resolvedMode, setMode, palette, setPalette]);

  return (
    <AppThemeContext.Provider value={contextValue}>
      <ThemeProvider mode={resolvedMode} onModeChange={setMode}>
        {children}
      </ThemeProvider>
    </AppThemeContext.Provider>
  );
}

// Compatibility re-export for existing Web consumers and tests.
export { useAppTheme } from "../hooks/useAppTheme";

export { DEFAULT_APP_THEME_PREFERENCES };
