// Typed errors services throw; stores show `message` to the user as-is, so write it for people.

import type { z } from "zod";

/** Input broke a rule. `fields` maps a form field to its message. */
export class ValidationError extends Error {
  readonly fields: Record<string, string>;
  constructor(message: string, fields: Record<string, string> = {}) {
    super(message);
    this.name = "ValidationError";
    this.fields = fields;
  }
}

/** A new entry would use an archived account or category. Screens offer to unarchive it and try again. */
export class ArchivedError extends ValidationError {
  readonly item: { kind: "account" | "category"; id: string; name: string };
  constructor(field: string, item: ArchivedError["item"]) {
    super(`${item.name} is archived.`, { [field]: `${item.name} is archived.` });
    this.name = "ArchivedError";
    this.item = item;
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

/** The change clashes with existing data (duplicate name, item still in use). */
export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

/** Storage failed. `cause` keeps the SQLite error for logs; the message stays human. */
export class RepositoryError extends Error {
  readonly cause: unknown;
  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "RepositoryError";
    this.cause = cause;
  }
}

/**
 * The messages of an error and its causes, joined. Drizzle wraps SQLite failures as
 * "Failed query: ..." with the real reason ("UNIQUE constraint failed") in `cause`.
 */
export function errorChainText(error: unknown): string {
  const parts: string[] = [];
  for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
    parts.push(e instanceof Error ? e.message : String(e));
    e = e instanceof Error ? e.cause : undefined;
  }
  return parts.join(" <- ");
}

/** A zod failure as a ValidationError: the first issue as the message, one message per field. */
function validationErrorFrom(issues: readonly { path: readonly PropertyKey[]; message: string }[]): ValidationError {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const field = String(issue.path[0] ?? "form");
    fields[field] ??= issue.message;
  }
  return new ValidationError(issues[0]?.message ?? "Check the highlighted fields.", fields);
}

/** One field's error, as both the message and that field's message. */
export const fieldError = (field: string, message: string) => new ValidationError(message, { [field]: message });

/** Checks input against `schema`: the parsed value, or a ValidationError for the form. */
export function parseInput<S extends z.ZodType>(schema: S, raw: unknown): z.output<S> {
  const result = schema.safeParse(raw);
  if (!result.success) throw validationErrorFrom(result.error.issues);
  return result.data;
}

const isTyped = (error: unknown) =>
  error instanceof ValidationError || error instanceof NotFoundError || error instanceof ConflictError || error instanceof RepositoryError;

/**
 * Runs a storage call: typed errors pass through, a UNIQUE clash becomes `conflictMessage`
 * (when given), anything else becomes a RepositoryError with a human message.
 */
export async function storage<T>(fn: () => Promise<T>, failMessage: string, conflictMessage?: string): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isTyped(error)) throw error;
    if (conflictMessage && /UNIQUE constraint failed/i.test(errorChainText(error))) {
      throw new ConflictError(conflictMessage);
    }
    throw new RepositoryError(failMessage, error);
  }
}
