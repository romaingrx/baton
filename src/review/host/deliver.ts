import { core, runProgram } from "../../kit/host";
import type { Outcome } from "../../kit/result";
import type { Recipient } from "../request";

/** Herdr holds a message for up to a minute while the person types in that terminal. */
const SEND_TIMEOUT = 120_000;

/** Types the review into the terminal that gets it, and sends it. */
export function deliver(to: Recipient, message: string): Promise<Outcome> {
  if (!to.command) return core(["send", to.terminal, message]);
  const [program = "", ...args] = to.command;
  return runProgram(program, [...args, message], {
    timeout: SEND_TIMEOUT,
    name: program.slice(program.lastIndexOf("/") + 1),
  });
}
