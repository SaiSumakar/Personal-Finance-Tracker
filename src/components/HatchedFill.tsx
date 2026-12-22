import Animated, { useAnimatedStyle } from "react-native-reanimated";
import Svg, { Defs, Line, Pattern, Rect } from "react-native-svg";

import { useGrow } from "@/components/motion";
import { useColors } from "@/theme";

/**
 * A bar fill `ratio` (0..1) wide; it grows in when shown and glides to a new ratio. `hatched` lays diagonal stripes over it, so "over budget"
 * reads without color. `id` must be unique on screen (it names the SVG pattern).
 */
export function HatchedFill({
  id,
  ratio,
  height,
  color,
  hatched,
  rounded = false,
}: {
  id: string;
  ratio: number;
  height: number;
  color: string;
  hatched: boolean;
  rounded?: boolean;
}) {
  const colors = useColors();
  const grow = useGrow(ratio);
  const wide = useAnimatedStyle(() => ({ width: `${grow.get() * 100}%` }));
  return (
    <Animated.View style={wide}>
      <Svg width="100%" height={height}>
        <Defs>
          <Pattern id={id} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <Line x1={0} y1={0} x2={0} y2={6} stroke={colors.surface} strokeWidth={2} />
          </Pattern>
        </Defs>
        <Rect width="100%" height={height} rx={rounded ? height / 2 : 0} fill={color} />
        {hatched && <Rect width="100%" height={height} fill={`url(#${id})`} />}
      </Svg>
    </Animated.View>
  );
}
