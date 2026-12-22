import { useEffect, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { motion } from "@/theme";

/** The theme's curves as easings. */
export const ease = {
  out: Easing.bezier(...motion.easeOut),
  in: Easing.bezier(...motion.easeIn),
  drawer: Easing.bezier(...motion.drawer),
};

// Layout animations follow the system's reduce-motion setting on their own.
const shift = LinearTransition.duration(motion.change).easing(ease.out);
const appear = FadeIn.duration(motion.change).easing(ease.out);
const vanish = FadeOut.duration(motion.exit).easing(ease.in);

/**
 * A card, row or chip that fades in or out, while its neighbours slide into the space it takes or
 * leaves. `fadeOut={false}` for things in a wrapping row that collapses: they'd fade over what moved up. Put a `LayoutAnimationConfig skipEntering` around the list so its first render doesn't fade.
 */
export function Reflow({ children, style, fadeOut = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; fadeOut?: boolean }) {
  return (
    <Animated.View layout={shift} entering={appear} exiting={fadeOut ? vanish : undefined} style={style}>
      {children}
    </Animated.View>
  );
}

/** A value that grows from 0 when shown and glides to each new target: chart bars. */
export function useGrow(target: number): SharedValue<number> {
  const reduceMotion = useReducedMotion();
  const value = useSharedValue(reduceMotion ? target : 0);
  useEffect(() => {
    value.set(reduceMotion ? target : withTiming(target, { duration: motion.change, easing: ease.out }));
  }, [target, reduceMotion, value]);
  return value;
}
