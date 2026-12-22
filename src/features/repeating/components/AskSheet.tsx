import { StyleSheet, Text, View } from "react-native";

import { Button, IconButton } from "@/components/controls";
import { Sheet } from "@/components/Sheet";
import { choose, closed, useAskStore } from "@/features/repeating/ask";
import { spacing, type, useColors } from "@/theme";

/** Draws the questions `askInSheet` asks while paying. Render once, at the root. */
export function AskHost() {
  const colors = useColors();
  const { question, open } = useAskStore();
  if (!question) return null;
  const cancel = () => choose("cancel");
  return (
    <Sheet open={open} onClose={cancel} onClosed={() => closed(question.id)}>
      {/* In the content, not the sheet's one-line title: a question can be long. The close button sits beside it. */}
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[type.title, styles.title, { color: colors.ink }]}>
            {question.title}
          </Text>
          <IconButton icon="close" label="Cancel" onPress={cancel} />
        </View>
        <Text style={[type.body, { color: colors.inkMuted }]}>{question.body}</Text>
      </View>
      <View style={styles.buttons}>
        <Button label={question.yes} onPress={() => choose("this")} />
        <Button label={question.no} variant="tonal" onPress={() => choose("new")} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  text: { gap: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { flex: 1 },
  buttons: { gap: spacing.sm },
});
