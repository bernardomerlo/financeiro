"use client";

import React, { useEffect, useId } from "react";
import Link, { useLinkStatus, type LinkProps } from "next/link";
import { Loader2 } from "lucide-react";
import { startNavProgress, stopNavProgress } from "@/core/lib/nav-progress-bus";

interface NavLinkProps
  extends LinkProps,
    Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> {
  icon?: React.ReactNode;
  spinnerClassName?: string;
  children?: React.ReactNode;
}

function NavLinkInner({
  icon,
  spinnerClassName = "w-3.5 h-3.5 animate-spin shrink-0",
  children,
}: {
  icon?: React.ReactNode;
  spinnerClassName?: string;
  children?: React.ReactNode;
}) {
  const { pending } = useLinkStatus();
  const reasonId = useId();

  useEffect(() => {
    const key = `link:${reasonId}`;
    if (pending) {
      startNavProgress(key);
    } else {
      stopNavProgress(key);
    }
    return () => {
      stopNavProgress(key);
    };
  }, [pending, reasonId]);

  return (
    <>
      {pending ? (
        <Loader2 className={spinnerClassName} aria-hidden="true" />
      ) : (
        icon
      )}
      {children}
    </>
  );
}

/**
 * Link with instant per-button spinner via Next.js `useLinkStatus()` and
 * global top progress bar synchronization.
 */
export function NavLink({
  icon,
  spinnerClassName,
  children,
  className,
  ...linkProps
}: NavLinkProps) {
  return (
    <Link {...linkProps} className={className}>
      <NavLinkInner icon={icon} spinnerClassName={spinnerClassName}>
        {children}
      </NavLinkInner>
    </Link>
  );
}
