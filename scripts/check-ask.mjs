// Run: npm run check. The questions asked in the app's own sheet while paying.
import assert from "node:assert/strict";

const { askInSheet, choose, closed, useAskStore } = await import("@/features/repeating/ask");

const question = { title: "When was Salary received?", body: "It was due on 1 Oct.", no: "Today", yes: "On 1 Oct (when due)" };
const state = () => useAskStore.getState();
/** What the sheet does: closes, then reports it closed. */
const answer = async (pending, choice) => {
  choose(choice);
  assert.equal(state().open, false, "closes on a choice");
  closed(state().question.id);
  return pending;
};

// Each choice comes back as itself, only once the sheet has closed
for (const choice of ["this", "new", "cancel"]) {
  const pending = askInSheet(question);
  assert.equal(state().open, true);
  assert.equal(state().question.yes, "On 1 Oct (when due)");
  assert.equal(await answer(pending, choice), choice);
  assert.equal(state().question, null, "gone after closing");
}

// A second tap while it slides away doesn't change the answer
{
  const pending = askInSheet(question);
  choose("this");
  choose("cancel");
  closed(state().question.id);
  assert.equal(await pending, "this");
}

// A new question while one is open: the open one counts as backed out of
{
  const first = askInSheet(question);
  const second = askInSheet({ ...question, title: "Is this it?" });
  assert.equal(await first, "cancel");
  assert.equal(state().question.title, "Is this it?");
  assert.equal(state().open, true);
  assert.equal(await answer(second, "new"), "new");
}

// A late closed() for an old question leaves the current one alone
{
  const first = askInSheet(question);
  const oldId = state().question.id;
  choose("cancel");
  closed(oldId);
  await first;
  const next = askInSheet(question);
  closed(oldId);
  assert.equal(state().open, true, "still asking");
  assert.equal(await answer(next, "this"), "this");
}

console.log("ask: ok");
