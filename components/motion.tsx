"use client";

import { animate, motion, MotionConfig, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";

/** Honours the operating system's "reduce motion" setting for every animation. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Fades and lifts its content in; use increasing delays to stagger a group. */
export function Reveal({ children, delay = 0, className, id }: { children: ReactNode; delay?: number; className?: string; id?: string }) {
  return (
    <motion.div id={id} className={className} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

/** A card that tips toward the pointer in 3D. */
export function Tilt({ children, className }: { children: ReactNode; className?: string }) {
  const rotateX = useSpring(useMotionValue(0), { stiffness: 220, damping: 18 });
  const rotateY = useSpring(useMotionValue(0), { stiffness: 220, damping: 18 });
  const reduced = useReducedMotion();
  function move(event: PointerEvent<HTMLDivElement>) {
    if (reduced || event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    rotateY.set(((event.clientX - box.left) / box.width - 0.5) * 12);
    rotateX.set(-((event.clientY - box.top) / box.height - 0.5) * 12);
  }
  return (
    <motion.div className={className} onPointerMove={move} onPointerLeave={() => { rotateX.set(0); rotateY.set(0); }} style={{ rotateX, rotateY, transformPerspective: 700 }} whileHover={{ y: -3 }}>
      {children}
    </motion.div>
  );
}

/** Counts up to a value. The final text is rendered first so it is correct without JavaScript. */
export function CountUp({ value, currency = false }: { value: number; currency?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const format = currency
    ? (amount: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: Number.isInteger(value) ? 0 : 2, minimumFractionDigits: 0 }).format(amount)
    : (amount: number) => Math.round(amount).toLocaleString("en-IN");
  useEffect(() => {
    const node = ref.current;
    if (!node || reduced || value === 0) return;
    const controls = animate(0, value, { duration: 0.9, ease: "easeOut", onUpdate: (latest) => { node.textContent = format(latest); } });
    return () => { controls.stop(); node.textContent = format(value); };
    // format is derived from value and currency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, currency, reduced]);
  return <span ref={ref}>{format(value)}</span>;
}
