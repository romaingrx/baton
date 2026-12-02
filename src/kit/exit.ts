import type { ExecResult } from "herdr";
import { asRecord, parseJson, text } from "./parse";
import { fail, ok, type Result } from "./result";

/**
 * What a program printed, from how its run went. A run that failed says why in
 * words: what the program wrote on stderr, else its exit code, else that it
 * could not start. `name` is what those words call the program.
 */
export function outputOf(ran: Result<ExecResult>, name: string): Result<string> {
  if (!ran.ok) return fail(ran.error || `${name} could not start`);
  const { code, stdout, stderr } = ran.value;
  return code === 0 ? ok(stdout) : fail(stderr.trim() || `${name} ended with code ${code}`);
}

/**
 * Why `hc` failed, in its own words. When no person reads its output, `hc`
 * writes a failure as JSON: `{"error":{"message":…}}`. Anything else stays
 * as it is.
 */
export function coreWords(error: string): string {
  const written = parseJson(error);
  const message = written.ok ? text(asRecord(asRecord(written.value).error).message) : null;
  return message ?? error;
}
