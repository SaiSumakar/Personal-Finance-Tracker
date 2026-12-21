import { useLocalSearchParams } from "expo-router";

import { PaySheet } from "@/features/repeating/screens/PaySheet";

/** Records one date (`due`) of a repeating payment (`id`), with a different amount, account or day if needed. */
export default function PayRoute() {
  const { id, due } = useLocalSearchParams<{ id: string; due: string }>();
  return <PaySheet id={id} due={due} />;
}
