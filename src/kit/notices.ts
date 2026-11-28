import { notify } from "herdr";
import { settle, type Outcome } from "./result";

/** Tells the person of a failure, with a notice. A step that worked says nothing. */
export function reportFailure(title: string, outcome: Outcome): void {
  if (!outcome.ok) notify({ title, body: outcome.error, level: "error" });
}

/** Tells the person when work that goes on behind what they see fails. */
export function reportFailureOf(title: string, work: () => Promise<Outcome>): void {
  void settle(work).then((outcome) => reportFailure(title, outcome));
}
