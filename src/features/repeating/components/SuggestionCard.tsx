import { format } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Amount, useMoney } from "@/components/Amount";
import { Button, Card, ListRow } from "@/components/controls";
import { Sheet } from "@/components/Sheet";
import { fromLocalDay } from "@/domain/dates";
import type { RepeatSuggestion } from "@/domain/insights";
import { notifyError } from "@/features/ledger/ledger.store";
import { spacing, type, useColors } from "@/theme";

import { refuse, track } from "../actions";

const around = (s: RepeatSuggestion) => `around the ${format(fromLocalDay(s.last), "do")}`;

/**
 * Offers to track payments that look monthly: all at once while nothing is tracked yet,
 * after that one at a time, biggest first.
 */
export function SuggestionCard({ suggestions, nothingTracked }: { suggestions: RepeatSuggestion[]; nothingTracked: boolean }) {
  const colors = useColors();
  const money = useMoney();
  const [choosing, setChoosing] = useState(false);
  // One answer at a time, until the card has caught up.
  const busy = useRef(false);
  useEffect(() => {
    busy.current = false;
  }, [suggestions]);

  if (suggestions.length === 0) return null;
  const answer = (action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    action().catch((e) => {
      busy.current = false;
      notifyError(e);
    });
  };

  if (nothingTracked && suggestions.length > 1) {
    return (
      <Card title={`${suggestions.length} payments look monthly`}>
        <Text style={[type.body, styles.intro, { color: colors.inkMuted }]}>Track them, and Home shows when each one is due.</Text>
        <View style={styles.list}>
          {suggestions.map((s) => (
            <View key={s.key} accessible style={styles.row}>
              <View style={styles.flex}>
                <Text numberOfLines={1} style={[type.body, { color: colors.ink }]}>
                  {s.name}
                </Text>
                <Text style={[type.label, { color: colors.inkMuted }]}>{around(s).replace("a", "A")}</Text>
              </View>
              <Amount value={s.amount} />
            </View>
          ))}
        </View>
        <Answers yes="Track all" onYes={() => answer(() => track(suggestions))} no="Choose" onNo={() => setChoosing(true)} />
        <ChooseSheet
          open={choosing}
          suggestions={suggestions}
          onClose={() => setChoosing(false)}
          onDone={(chosen, rest) => {
            setChoosing(false);
            answer(() => track(chosen, rest));
          }}
        />
      </Card>
    );
  }

  const [first] = suggestions;
  return (
    <Card title={`${first.name} looks monthly`}>
      <Text style={[type.body, styles.intro, { color: colors.inkMuted }]}>
        {money(first.amount)} {around(first)} each month
      </Text>
      <Answers yes="Track it" onYes={() => answer(() => track([first]))} no="No thanks" onNo={() => answer(() => refuse(first))} />
    </Card>
  );
}

function Answers({ yes, onYes, no, onNo }: { yes: string; onYes: () => void; no: string; onNo: () => void }) {
  return (
    <View style={styles.actions}>
      <View style={styles.flex}>
        <Button label={yes} variant="tonal" onPress={onYes} />
      </View>
      <View style={styles.flex}>
        <Button label={no} variant="outline" onPress={onNo} />
      </View>
    </View>
  );
}

type ChooseProps = {
  open: boolean;
  suggestions: RepeatSuggestion[];
  onClose: () => void;
  onDone: (chosen: RepeatSuggestion[], rest: RepeatSuggestion[]) => void;
};

function ChooseSheet({ open, suggestions, onClose, onDone }: ChooseProps) {
  const colors = useColors();
  const money = useMoney();
  const [off, setOff] = useState<string[]>([]);
  const chosen = suggestions.filter((s) => !off.includes(s.key));
  const rest = suggestions.filter((s) => off.includes(s.key));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="What should Trace track?"
      footer={<Button label={chosen.length > 0 ? `Track ${chosen.length}` : "Track none"} onPress={() => onDone(chosen, rest)} />}
    >
      <Text style={[type.body, { color: colors.inkMuted }]}>The ones you turn off won’t be suggested again.</Text>
      <View style={styles.bleed}>
        {suggestions.map((s) => {
          const on = !off.includes(s.key);
          return (
            <ListRow
              key={s.key}
              title={s.name}
              subtitle={`${money(s.amount)} ${around(s)}`}
              on={on}
              onPress={() => setOff(on ? [...off, s.key] : off.filter((k) => k !== s.key))}
            />
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { marginTop: -spacing.md },
  list: { gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  actions: { flexDirection: "row", gap: spacing.sm },
  bleed: { marginHorizontal: -spacing.lg },
});
