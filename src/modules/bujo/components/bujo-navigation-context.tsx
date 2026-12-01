"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";

export interface BujoNavigationStateValue {
  activeDate: string | null;
  isLoadingDay: boolean;
}

export interface BujoNavigationActionsValue {
  setActiveDate: (date: string) => void;
  setIsLoadingDay: (loading: boolean) => void;
  registerDayNavigator: (fn: ((targetDate: string) => void) | null) => void;
  navigateToDay: (targetDate: string) => boolean;
}

export interface BujoNavigationContextValue
  extends BujoNavigationStateValue,
    BujoNavigationActionsValue {}

const BujoNavigationStateContext =
  createContext<BujoNavigationStateValue | null>(null);
const BujoNavigationActionsContext =
  createContext<BujoNavigationActionsValue | null>(null);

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

  // Referentially stable across activeDate / isLoadingDay state changes
  const actionsValue = useMemo<BujoNavigationActionsValue>(
    () => ({
      setActiveDate,
      setIsLoadingDay,
      registerDayNavigator,
      navigateToDay,
    }),
    // setActiveDate, setIsLoadingDay, registerDayNavigator, navigateToDay are all permanent stable refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const stateValue = useMemo<BujoNavigationStateValue>(
    () => ({
      activeDate,
      isLoadingDay,
    }),
    [activeDate, isLoadingDay]
  );

  return (
    <BujoNavigationActionsContext.Provider value={actionsValue}>
      <BujoNavigationStateContext.Provider value={stateValue}>
        {children}
      </BujoNavigationStateContext.Provider>
    </BujoNavigationActionsContext.Provider>
  );
}

export function useBujoNavigationActions(): BujoNavigationActionsValue | null {
  return useContext(BujoNavigationActionsContext);
}

export function useBujoNavigationState(): BujoNavigationStateValue | null {
  return useContext(BujoNavigationStateContext);
}

export function useBujoNavigation(): BujoNavigationContextValue | null {
  const state = useContext(BujoNavigationStateContext);
  const actions = useContext(BujoNavigationActionsContext);
  return useMemo(() => {
    if (!state || !actions) return null;
    return {
      ...state,
      ...actions,
    };
  }, [state, actions]);
}
