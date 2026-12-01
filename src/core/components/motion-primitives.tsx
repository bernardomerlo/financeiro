"use client";

import { motion, type HTMLMotionProps, type Variants } from "framer-motion";
import type { ReactNode } from "react";

export const EASE_FLUID = [0.22, 1, 0.36, 1] as const;

export const SPRING_SNAPPY = {
  type: "spring",
  stiffness: 440,
  damping: 32,
  mass: 0.78,
} as const;

export const SPRING_GENTLE = {
  type: "spring",
  stiffness: 320,
  damping: 28,
  mass: 0.9,
} as const;

export const SPRING_SHEET = {
  type: "spring",
  stiffness: 380,
  damping: 34,
  mass: 0.85,
} as const;

export const MODAL_BACKDROP_TRANSITION = {
  duration: 0.16,
  ease: EASE_FLUID,
} as const;

export const FADE_UP_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.22,
      ease: EASE_FLUID,
    },
  },
};

export const STAGGER_CONTAINER_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.035,
      delayChildren: 0.02,
    },
  },
};

interface StaggerGridProps extends HTMLMotionProps<"div"> {
  children: ReactNode;
  staggerDelay?: number;
}

export function StaggerGrid({
  children,
  staggerDelay,
  variants,
  ...props
}: StaggerGridProps) {
  const resolvedVariants: Variants =
    variants ??
    (staggerDelay !== undefined
      ? {
          hidden: { opacity: 0 },
          visible: {
            opacity: 1,
            transition: {
              staggerChildren: staggerDelay,
              delayChildren: 0.02,
            },
          },
        }
      : STAGGER_CONTAINER_VARIANTS);

  return (
    <motion.div
      variants={resolvedVariants}
      initial="hidden"
      animate="visible"
      {...props}
    >
      {children}
    </motion.div>
  );
}

interface StaggerItemProps extends HTMLMotionProps<"div"> {
  children: ReactNode;
}

export function StaggerItem({
  children,
  variants = FADE_UP_VARIANTS,
  ...props
}: StaggerItemProps) {
  return (
    <motion.div variants={variants} {...props}>
      {children}
    </motion.div>
  );
}

interface TabPillProps {
  layoutId: string;
  className?: string;
}

export function TabPill({ layoutId, className }: TabPillProps) {
  return (
    <motion.span
      layoutId={layoutId}
      transition={SPRING_SNAPPY}
      aria-hidden="true"
      className={className}
    />
  );
}

interface AnimatedProgressBarProps {
  percent: number;
  trackClassName?: string;
  barClassName?: string;
}

export function AnimatedProgressBar({
  percent,
  trackClassName = "h-2 w-full overflow-hidden rounded-full bg-[#e6ece7]",
  barClassName = "h-full w-full rounded-full bg-[#2d5a3c]",
}: AnimatedProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));

  return (
    <div className={trackClassName}>
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped / 100 }}
        transition={{ duration: 0.42, ease: EASE_FLUID }}
        style={{ transformOrigin: "left center" }}
        className={barClassName}
      />
    </div>
  );
}

interface FadeSectionProps extends HTMLMotionProps<"section"> {
  children: ReactNode;
  delay?: number;
}

export function FadeSection({
  children,
  delay = 0,
  ...props
}: FadeSectionProps) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: EASE_FLUID, delay }}
      {...props}
    >
      {children}
    </motion.section>
  );
}
