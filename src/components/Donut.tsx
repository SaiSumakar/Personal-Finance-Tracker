import Svg, { Circle, G } from "react-native-svg";

type Slice = { key: string; value: number; color: string };

const R = 15.915; // circumference 100, so dash lengths are percentages
const GAP = 0.8;

/** Decorative donut; the legend next to it carries the numbers and the taps. */
export function Donut({ slices, size = 128, track }: { slices: Slice[]; size?: number; track: string }) {
  const total = slices.reduce((t, s) => t + s.value, 0);
  let offset = 25; // start at 12 o'clock
  return (
    <Svg width={size} height={size} viewBox="0 0 42 42" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx="21" cy="21" r={R} fill="none" stroke={track} strokeWidth="6" />
      <G>
        {total > 0 &&
          slices.map((s) => {
            const pct = (s.value / total) * 100;
            const dash = Math.max(pct - (slices.length > 1 ? GAP : 0), 0.0001);
            const circle = (
              <Circle
                key={s.key}
                cx="21"
                cy="21"
                r={R}
                fill="none"
                stroke={s.color}
                strokeWidth="6"
                strokeDasharray={`${dash} ${100 - dash}`}
                strokeDashoffset={offset}
              />
            );
            offset -= pct;
            return circle;
          })}
      </G>
    </Svg>
  );
}
