"use client";

import { motion } from "framer-motion";
import { EASE_FLUID } from "@/core/components/motion-primitives";

export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18, ease: EASE_FLUID }}
    >
      {children}
    </motion.div>
  );
}
