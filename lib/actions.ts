import "server-only";
import { errorMessage } from "@/lib/errors";

type Outcome<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Runs a service call and captures rule violations as messages. Keeps redirect()
 * out of try/catch, where its control-flow exception would be swallowed.
 */
export async function attempt<T>(work: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/** Adds a message to a path as a query parameter. */
export function withMessage(path: string, key: string, message: string | number = 1) {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(String(message))}`;
}
