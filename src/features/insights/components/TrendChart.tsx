import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import Svg, { Circle, Line, Polygon, Polyline } from "react-native-svg";

import { Amount, useMoney } from "@/components/Amount";
import { Icon } from "@/components/Icon";
import { useGrow } from "@/components/motion";
import { axisTop, spendChange } from "@/domain/summary";
import { spacing, tabular, type, useColors } from "@/theme";

type Props = {
  /** Running totals; `current` stops today while the period is running. */
  current: number[];
  previous: number[];
  /** Points across the whole period. */
  length: number;
  /** What the period before came to by the same point. */
  before: number;
  /** Label for point i, e.g. "12 Dec" or "Mar". */
  pointLabel: (index: number) => string;
  currentName: string;
  previousName: string;
  /** Ends "₹2,310 less than …", e.g. "by this point last month". */
  comparedWith: string;
};

const HEIGHT = 140;
const PAD = 6;

/** The period's spending and how it compares, then its running total (solid) against the last one (dashed). Drag to read values. */
export function TrendChart({ current, previous, length, before, pointLabel, currentName, previousName, comparedWith }: Props) {
  const colors = useColors();
  const money = useMoney();
  const [width, setWidth] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  // The lines draw in from the left once the chart has a width.
  const reveal = useGrow(width > 0 ? 1 : 0);
  const revealed = useAnimatedStyle(() => ({ width: `${reveal.value * 100}%` }));

  // A longer month before this one is cut to this one's days, so the axis fits the period on screen.
  const earlier = previous.slice(0, length);
  const top = axisTop(Math.max(...current, ...earlier));
  const x = (i: number) => PAD + (i / Math.max(length - 1, 1)) * (width - PAD * 2);
  const y = (v: number) => HEIGHT - PAD - (v / top) * (HEIGHT - PAD * 2);
  const line = (series: number[]) => series.map((v, i) => `${x(i)},${y(v)}`).join(" ");

  const last = current.length - 1;
  const total = current[last] ?? 0;
  // The period before counts if it spent anything at all, even when it had spent nothing yet by this point.
  const change = spendChange(total, before, previous.at(-1) ?? 0);
  const hasEarlier = change !== null;
  const diff = change ?? 0;
  const compared =
    change === null
      ? null
      : before === 0 && total > 0
        ? `Nothing spent ${comparedWith}`
        : diff === 0
          ? `The same as ${comparedWith}`
          : `${money(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than ${comparedWith}`;
  const tone = diff > 0 ? colors.warning : colors.income;
  // At the latest point use the like-for-like figure: a year's last bucket is only part of a month.
  const earlierAt = (i: number) => (i === last ? before : earlier[i]);
  const pick = (locationX: number) =>
    setScrub(Math.min(length - 1, Math.max(0, Math.round(((locationX - PAD) / Math.max(width - PAD * 2, 1)) * (length - 1)))));

  return (
    <View style={styles.wrap}>
      <View>
        <Amount value={total} role="balance" />
        {compared ? (
          <View style={styles.compared}>
            {diff !== 0 && <Icon name={diff > 0 ? "up" : "down"} color={tone} size={16} />}
            <Text style={[type.label, styles.flex, { color: diff === 0 ? colors.inkMuted : tone }]}>{compared}</Text>
          </View>
        ) : (
          <Text style={[type.label, { color: colors.inkMuted }]}>No earlier spending to compare with.</Text>
        )}
      </View>

      <View>
        <View
          accessible
          accessibilityLabel={`Chart of running spending. ${currentName}: ${money(total)}. ${compared ?? ""}`}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
          onResponderMove={(e) => pick(e.nativeEvent.locationX)}
          onResponderRelease={() => setScrub(null)}
          onResponderTerminate={() => setScrub(null)}
          style={{ height: HEIGHT }}
        >
          {width > 0 && (
            <Animated.View pointerEvents="none" style={[styles.reveal, revealed]}>
              <Svg width={width} height={HEIGHT}>
                {[0, top / 2, top].map((v) => (
                  <Line key={v} x1={PAD} x2={width - PAD} y1={y(v)} y2={y(v)} stroke={colors.line} strokeWidth={1} />
                ))}
                {current.length > 1 && <Polygon points={`${x(0)},${y(0)} ${line(current)} ${x(last)},${y(0)}`} fill={colors.ink} fillOpacity={0.07} />}
                {hasEarlier && <Polyline points={line(earlier)} fill="none" stroke={colors.inkMuted} strokeWidth={1.5} strokeDasharray="4 4" />}
                {current.length > 1 && <Polyline points={line(current)} fill="none" stroke={colors.ink} strokeWidth={2.5} strokeLinejoin="round" />}
                {scrub !== null && <Line x1={x(scrub)} x2={x(scrub)} y1={PAD} y2={HEIGHT - PAD} stroke={colors.accent} strokeWidth={1} />}
                {scrub !== null && hasEarlier && earlier[scrub] !== undefined && (
                  <Circle cx={x(scrub)} cy={y(earlier[scrub])} r={4} fill={colors.surface} stroke={colors.inkMuted} strokeWidth={1.5} />
                )}
                {current.length > 0 && (scrub === null || scrub <= last) && <Circle cx={x(scrub ?? last)} cy={y(current[scrub ?? last])} r={4} fill={colors.ink} />}
              </Svg>
            </Animated.View>
          )}
          <Text pointerEvents="none" style={[type.label, tabular, styles.top, { color: colors.inkMuted }]}>
            {money(top)}
          </Text>
        </View>
        <View style={styles.axis} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[0, Math.floor((length - 1) / 2), length - 1].map((i) => (
            <Text key={i} style={[type.label, { color: colors.inkMuted }]}>
              {pointLabel(i)}
            </Text>
          ))}
        </View>
      </View>

      <View style={styles.legend}>
        {scrub !== null ? (
          <Text style={[type.label, tabular, { color: colors.ink }]}>
            {pointLabel(scrub)}
            {scrub <= last && `: ${money(current[scrub])}`}
            {hasEarlier && earlierAt(scrub) !== undefined && ` · ${previousName}: ${money(earlierAt(scrub))}`}
          </Text>
        ) : (
          <>
            <Text style={[type.label, { color: colors.ink }]}>━ {currentName}</Text>
            {hasEarlier && <Text style={[type.label, { color: colors.inkMuted }]}>┅ {previousName}</Text>}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  reveal: { height: HEIGHT, overflow: "hidden" },
  compared: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  flex: { flex: 1 },
  top: { position: "absolute", left: PAD, top: PAD + 2 },
  axis: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: PAD },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.lg, minHeight: 18 },
});
