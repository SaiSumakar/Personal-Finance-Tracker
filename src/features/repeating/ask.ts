import { create } from "zustand";

/** `yes` and `no` are the two choices; `cancel` is closing without one. */
export type Answer = "this" | "new" | "cancel";
export type Question = { title: string; body: string; no: string; yes: string };

type State = {
  question: (Question & { id: number }) | null;
  /** False while the sheet slides away; the answer waits for it to be gone. */
  open: boolean;
  answer: Answer;
};

export const useAskStore = create<State>(() => ({ question: null, open: false, answer: "cancel" }));

let nextId = 0;
const waiting = new Map<number, (answer: Answer) => void>();

/** Asks in the app's own sheet (AskHost). Resolves once the sheet has closed, so a next question opens cleanly. */
export function askInSheet(question: Question): Promise<Answer> {
  // Only one at a time: one still open counts as backed out of, unless a choice was already made.
  const previous = useAskStore.getState().question;
  if (previous) closed(previous.id);
  const id = ++nextId;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    useAskStore.setState({ question: { ...question, id }, open: true, answer: "cancel" });
  });
}

/** A choice, or the close button, backdrop or Back ("cancel"). Later taps while it closes are ignored. */
export function choose(answer: Answer) {
  if (!useAskStore.getState().open) return;
  useAskStore.setState({ open: false, answer });
}

/** The sheet has finished closing: hands over the answer. */
export function closed(id: number, answer = useAskStore.getState().answer) {
  waiting.get(id)?.(answer);
  waiting.delete(id);
  useAskStore.setState((s) => (s.question?.id === id ? { question: null, open: false } : s));
}
