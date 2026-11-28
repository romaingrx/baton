// The mod's calls to the scripts of the agent kit, from the mod's own copy of
// the kit: `mods/projects/agent`.

import { appHome } from "herdr";
import { runProgram } from "../../kit/host";
import { MOD } from "../../kit/mod";
import type { Outcome } from "../../kit/result";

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
