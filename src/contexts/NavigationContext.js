"use client";

import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";

const DEFAULT_PATH = "/holdings";
const STORAGE_KEY = "fb_active_path";

export const ALLOWED_APP_PATHS = [
  "/holdings",
  "/transactions/trading",
  "/transactions/dividends",
  "/dividends",
  "/trades",
  "/backtest",
  "/volatility",
  "/risk-return",
];

const NavigationContext = createContext({
  activePath: DEFAULT_PATH,
  navigate: () => {},
});

export function NavigationProvider({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [activePath, setActivePath] = useState(DEFAULT_PATH);

  // 초기 진입 시 sessionStorage 복원 또는 직접 하위 URL 접속 시 루트(/)로 정리
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (pathname && pathname !== "/" && ALLOWED_APP_PATHS.includes(pathname)) {
      sessionStorage.setItem(STORAGE_KEY, pathname);
      setTimeout(() => setActivePath(pathname), 0);
      window.history.replaceState(null, "", "/");
      return;
    }
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved && ALLOWED_APP_PATHS.includes(saved)) {
      setTimeout(() => setActivePath(saved), 0);
    }
  }, [pathname]);

  const navigate = useCallback(
    (href) => {
      if (!href) return;
      const target = ALLOWED_APP_PATHS.includes(href) ? href : DEFAULT_PATH;
      setActivePath(target);
      if (typeof window !== "undefined") {
        sessionStorage.setItem(STORAGE_KEY, target);
        window.scrollTo(0, 0);
        if (window.location.pathname !== "/") {
          router.replace("/");
        }
      }
    },
    [router]
  );

  return (
    <NavigationContext.Provider value={{ activePath, navigate }}>
      {children}
    </NavigationContext.Provider>
  );
}

export function useAppNavigation() {
  return useContext(NavigationContext);
}
