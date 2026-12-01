// The mod's calls to the scripts of the agent kit, from the mod's own copy of
// the kit: `mods/projects/agent`.

import { appHome } from "herdr";
import { runProgram } from "../../kit/host";
import { startedAddress } from "../model/agent-kit";
import { MOD } from "../mod";
import { fail, ok, type Outcome, type Result } from "../../kit/result";

/** The launcher checks the machine, copies its scripts there and starts Claude: give it time on a slow line. */
const START_TIMEOUT = 180_000;
/** Herdr holds a message for up to a minute while the person types in that terminal. */
const SEND_TIMEOUT = 120_000;

/** A script of the kit, as this computer has it. */
export function kitScript(name: string): string {
  return `${appHome()}/mods/${MOD}/agent/${name}`;
}

/**
 * Types a message into a session's terminal and sends it. The kit does it: it
 * refuses a terminal whose Claude ended, where the message would run as
 * commands of a shell.
 */
export function sendToSession(terminal: string, message: string): Promise<Outcome> {
  return runProgram(kitScript("tell.sh"), [terminal, message], { timeout: SEND_TIMEOUT, name: "tell.sh" });
}

/** Starts the project's orchestrator in a space of its own. `machine` is null for this computer. */
export function startProject(name: string, machine: string | null, cwd: string): Promise<Outcome> {
  const args = ["orchestrator", name, "--cwd", cwd, ...(machine ? ["--on", machine] : [])];
  return runProgram(kitScript("start.sh"), args, { timeout: START_TIMEOUT, name: "start.sh" });
}

/**
 * Resolves a thread: marks it as put away and ends its session. The kit does
 * it, as it does for the orchestrator: it keeps the id of the conversation on
 * the terminal first, so that the thread can be resumed.
 */
export function resolveThread(terminal: string): Promise<Outcome> {
  return runProgram(kitScript("resolve.sh"), [terminal], { timeout: SEND_TIMEOUT, name: "resolve.sh" });
}

/**
 * Brings back a thread whose session ended, with its conversation, on its own
 * machine. Gives the address of its new terminal, which takes the place of
 * the one that ended.
 */
export async function resumeThread(terminal: string): Promise<Result<string>> {
  const options = { timeout: START_TIMEOUT, name: "start.sh" };
  const started = await runProgram(kitScript("start.sh"), ["resume", terminal], options);
  if (!started.ok) return started;
  const address = startedAddress(started.value);
  return address === null ? fail(`start.sh did not name the thread's terminal: ${started.value}`) : ok(address);
}

/** Puts the mod's own kit on a machine, in place of an older one there. `machine` is null for this computer. */
export function putKit(machine: string | null): Promise<Outcome> {
  return runProgram(kitScript("put.sh"), machine ? [machine] : [], { timeout: START_TIMEOUT, name: "put.sh" });
}

/**
 * Moves a project's memory folder on one machine to the folder of its new name.
 * The kit does it: it puts itself on that machine first, which takes the time
 * of a start on a slow line.
 */
export function moveMemory(on: string | null, from: string, to: string): Promise<Outcome> {
  const args = [from, to, ...(on ? [on] : [])];
  return runProgram(kitScript("move-memory.sh"), args, { timeout: START_TIMEOUT, name: "the move of the memory" });
}
