import { format } from "date-fns";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useMoney } from "@/components/Amount";
import { Button, IconButton, ListRow, TextButton } from "@/components/controls";
import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { fromLocalDay } from "@/domain/dates";
import type { RepeatSuggestion } from "@/domain/insights";
import { notifyError } from "@/features/ledger/ledger.store";
import { radius, spacing, type, useColors } from "@/theme";

import { refuse, track } from "../actions";

const looks = (list: RepeatSuggestion[]) => (list.every((s) => s.unit === "month") ? "monthly" : "regular");
const around = (s: RepeatSuggestion) => (s.unit === "month" ? `around the ${format(fromLocalDay(s.last), "do")}` : `every ${s.every} days`);

/**
 * Offers to track payments that look monthly: all at once while nothing is tracked yet,
 * after that one at a time, biggest first. Sits at the foot of Coming up, quieter than what is due.
 */
export function Suggestions({ suggestions, nothingTracked }: { suggestions: RepeatSuggestion[]; nothingTracked: boolean }) {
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
      <View>
        <Suggestion title={`${suggestions.length} payments look ${looks(suggestions)}`} detail={suggestions.map((s) => s.name).join(", ")} />
        <View style={styles.actions}>
          <TextButton label="Track all" accent onPress={() => answer(() => track(suggestions))} />
          <TextButton label="Choose" onPress={() => setChoosing(true)} />
        </View>
        <ChooseSheet
          open={choosing}
          suggestions={suggestions}
          onClose={() => setChoosing(false)}
          onDone={(chosen, rest) => {
            setChoosing(false);
            answer(() => track(chosen, rest));
          }}
        />
      </View>
    );
  }

  const [first] = suggestions;
  return (
    <Suggestion title={`${first.name} looks ${looks([first])}`} detail={`${money(first.amount)} ${around(first)}`}>
      <TextButton label="Track" accent accessibilityLabel={`Track ${first.name}`} onPress={() => answer(() => track([first]))} />
      <View style={styles.dismiss}>
        <IconButton icon="close" label={`No thanks, don't suggest ${first.name}`} onPress={() => answer(() => refuse(first))} />
      </View>
    </Suggestion>
  );
}

/** Lines up with the payments above; the dashed tile and muted text say it isn't one yet. */
function Suggestion({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  const colors = useColors();
  const muted = { color: colors.inkMuted };
  return (
    <View style={styles.row}>
      <View style={[styles.tile, { borderColor: colors.line }]}>
        <Icon name="repeat" color={colors.inkMuted} size={20} />
      </View>
      <View accessible style={styles.text}>
        <Text numberOfLines={2} style={[type.body, muted]}>
          {title}
        </Text>
        <Text numberOfLines={2} style={[type.label, muted]}>
          {detail}
        </Text>
      </View>
      {children}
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
  row: { flexDirection: "row", alignItems: "center" },
  tile: { width: 48, minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderStyle: "dashed", alignItems: "center", justifyContent: "center", marginRight: spacing.md },
  text: { flex: 1, gap: 2 },
  // Its icon ends where the amounts above do.
  dismiss: { marginLeft: -spacing.sm, marginRight: -13 },
  // Under the text, past the tile.
  actions: { flexDirection: "row", marginLeft: 48 },
  bleed: { marginHorizontal: -spacing.lg },
});
