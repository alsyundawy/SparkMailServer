import { useEffect, useState } from "react";

const STORAGE_KEY = "sparkmail_theme";

export function useDarkMode(defaultDark = true) {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === "undefined") {
      return defaultDark;
    }
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "light") return false;
    if (stored === "dark") return true;
    return defaultDark;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
      window.localStorage.setItem(STORAGE_KEY, "dark");
    } else {
      root.classList.remove("dark");
      window.localStorage.setItem(STORAGE_KEY, "light");
    }
    const themeColor = isDark ? "#09090b" : "#f8fafc";
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", themeColor);
    }
  }, [isDark]);

  return {
    isDark,
    toggleDarkMode: () => setIsDark((prev) => !prev),
    setDarkMode: setIsDark,
  };
}
