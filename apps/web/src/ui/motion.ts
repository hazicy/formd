import type { Transition } from "motion/react";

export const islandSpring: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 36,
  mass: 0.8,
};

export const pillSpring: Transition = {
  type: "spring",
  stiffness: 480,
  damping: 38,
};

export const panelTransition: Transition = {
  duration: 0.2,
  ease: [0.2, 0, 0, 1],
};
