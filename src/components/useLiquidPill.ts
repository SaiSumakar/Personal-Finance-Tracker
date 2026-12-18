import { useEffect } from "react";
import { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";

import { motion } from "@/theme";

/**
 * One pill sliding over equal slots (the tab bar, pill tabs). Its two edges are in slot units:
 * the edge in the direction of travel leads and the other trails, so the pill stretches toward
 * the new slot and then settles, like a drop of liquid. `left`/`right` let a slot see how much
 * of it the pill covers.
 */
export function useLiquidPill(index: number, slotWidth: number, pad: number) {
  const reduceMotion = useReducedMotion();
  const left = useSharedValue(index);
  const right = useSharedValue(index + 1);

  useEffect(() => {
    if (reduceMotion) {
      left.set(index);
      right.set(index + 1);
      return;
    }
    const forward = index >= left.get();
    left.set(withSpring(index, forward ? motion.trail : motion.lead));
    right.set(withSpring(index + 1, forward ? motion.lead : motion.trail));
  }, [index, left, right, reduceMotion]);

  const style = useAnimatedStyle(() => ({
    left: pad + left.value * slotWidth,
    width: Math.max(right.value - left.value, 0) * slotWidth,
  }));

  return { style, left, right, reduceMotion };
}
