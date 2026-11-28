"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";

interface BujoNavigationContextValue {
  activeDate: string | null;
  setActiveDate: (date: string) => void;
  isLoadingDay: boolean;
  setIsLoadingDay: (loading: boolean) => void;
  registerDayNavigator: (fn: ((targetDate: string) => void) | null) => void;
  navigateToDay: (targetDate: string) => boolean;
}

const BujoNavigationContext =
  createContext<BujoNavigationContextValue | null>(null);

export function BujoNavigationProvider({
  initialDate,
  children,
}: {
  initialDate: string | null;
  children: React.ReactNode;
}) {
  const [activeDate, setActiveDate] = useState<string | null>(initialDate);
  const [isLoadingDay, setIsLoadingDay] = useState(false);
  const navigatorRef = useRef<((targetDate: string) => void) | null>(null);

  const registerDayNavigator = useCallback(
    (fn: ((targetDate: string) => void) | null) => {
      navigatorRef.current = fn;
    },
    []
  );

  const navigateToDay = useCallback((targetDate: string): boolean => {
    if (!navigatorRef.current) return false;
    navigatorRef.current(targetDate);
    return true;
  }, []);

  return (
    <BujoNavigationContext.Provider
      value={{
        activeDate,
        setActiveDate,
        isLoadingDay,
        setIsLoadingDay,
        registerDayNavigator,
        navigateToDay,
      }}
    >
      {children}
    </BujoNavigationContext.Provider>
  );
}

export function useBujoNavigation() {
  return useContext(BujoNavigationContext);
}
