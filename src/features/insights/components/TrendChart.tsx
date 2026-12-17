import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Polyline } from "react-native-svg";

import { formatMoney } from "@/domain/money";
import { useSettingsStore } from "@/features/settings/stores/settings.store";
import { spacing, type, useColors } from "@/theme";

type Props = {
  current: number[];
  previous: number[];
  /** Label for point i, e.g. "Day 12" or "Mar". */
  pointLabel: (index: number) => string;
  currentName: string;
  previousName: string;
};

const HEIGHT = 140;
const PAD = 6;

/** Running spend this period (solid) against the last one (dashed). Drag across to read values. */
export function TrendChart({ current, previous, pointLabel, currentName, previousName }: Props) {
  const colors = useColors();
  const currency = useSettingsStore((s) => s.settings.currency);
  const hidden = useSettingsStore((s) => s.settings.hideBalances);
  const [width, setWidth] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);

  const points = Math.max(current.length, previous.length, 2);
  const max = Math.max(...current, ...previous, 1);
  const x = (i: number) => PAD + (i / (points - 1)) * (width - PAD * 2);
  const y = (v: number) => HEIGHT - PAD - (v / max) * (HEIGHT - PAD * 2);
  const line = (series: number[]) => series.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const money = (v: number | undefined) => (v === undefined ? "—" : hidden ? "₹ • • • •" : formatMoney(v, currency));

  const nowValue = current.at(-1) ?? 0;
  const sameDayBefore = previous[Math.max(current.length - 1, 0)];
  const summary = `${currentName}: ${money(nowValue)} so far. ${previousName}: ${money(sameDayBefore)} by the same point.`;
  const pick = (locationX: number) =>
    setScrub(Math.min(points - 1, Math.max(0, Math.round(((locationX - PAD) / Math.max(width - PAD * 2, 1)) * (points - 1)))));

  return (
    <View style={styles.wrap}>
      <View
        accessible
        accessibilityLabel={summary}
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
          <Svg width={width} height={HEIGHT}>
            <Line x1={PAD} x2={width - PAD} y1={HEIGHT - PAD} y2={HEIGHT - PAD} stroke={colors.line} strokeWidth={1} />
            {previous.length > 1 && (
              <Polyline points={line(previous)} fill="none" stroke={colors.inkMuted} strokeWidth={1.5} strokeDasharray="4 4" />
            )}
            {current.length > 1 && <Polyline points={line(current)} fill="none" stroke={colors.ink} strokeWidth={2.5} />}
            {current.length > 0 && <Circle cx={x(current.length - 1)} cy={y(nowValue)} r={3.5} fill={colors.ink} />}
            {scrub !== null && (
              <Line x1={x(scrub)} x2={x(scrub)} y1={PAD} y2={HEIGHT - PAD} stroke={colors.accent} strokeWidth={1} />
            )}
          </Svg>
        )}
      </View>
      <View style={styles.legend}>
        {scrub !== null ? (
          <Text style={[type.label, { color: colors.ink }]}>
            {pointLabel(scrub)}: {money(current[scrub])} · before {money(previous[scrub])}
          </Text>
        ) : (
          <>
            <Text style={[type.label, { color: colors.ink }]}>━ {currentName}</Text>
            <Text style={[type.label, { color: colors.inkMuted }]}>┅ {previousName}</Text>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  legend: { flexDirection: "row", gap: spacing.lg, minHeight: 18 },
});
