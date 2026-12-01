import type { Status } from "herdr";
import { asRecord, text, type Raw } from "../../kit/parse";
import { parseDeclared } from "./pulls";
import { parseReported, parseStatus, type Reported } from "./status";

/** A core terminal, with the fields this mod reads. */
export interface Terminal {
  readonly address: string;
  readonly machine: string | null;
  readonly name: string | null;
  /** What the program wrote as the terminal's title. */
  readonly title: string;
  readonly status: Status | null;
  readonly activity: string | null;
  /** When its status last changed, in ms since the epoch. */
  readonly since: number | null;
  readonly agent: boolean;
  readonly project: string | null;
  readonly role: string | null;
  /** The thread's name for the person: its `title` label. */
  readonly heading: string | null;
  readonly reported: Reported | null;
  /** Put away by the person or the orchestrator. */
  readonly resolved: boolean;
  /** The URLs of the pull requests its thread declared, from its `pulls` label. */
  readonly declared: readonly string[];
  /** The version of the kit that started it, from its `kit` label. */
  readonly kit: string | null;
  /** False for a terminal whose program ended. The core keeps it with its labels, and nothing runs there. */
  readonly live: boolean;
  /** True for a session of the kit whose Claude ended: its terminal is finished, or holds only a shell. */
  readonly ended: boolean;
}

/** The role of a session that does one task. `start.sh` sets it. */
export const THREAD_ROLE = "thread";

/**
 * How long Claude may take to come up in a new terminal, in ms. Until then, a
 * terminal without it is one that starts. `start.sh` waits as long before it
 * takes such a terminal for a leftover shell.
 */
export const STARTING = 60_000;

/**
 * What the thread last reported, while that report is about its current turn.
 * `report.sh` stores the turn it ran in: once the person answers, the agent
 * is in a later turn and the report is behind it.
 */
function currentReport(labels: Raw, turn: unknown): Reported | null {
  return String(labels["report-turn"]) === String(turn) ? parseReported(labels.state) : null;
}

/** `vps/t7` runs on `vps`; a bare `t7` runs on this computer. */
export function machineOf(address: string): string | null {
  const slash = address.indexOf("/");
  return slash < 0 ? null : address.slice(0, slash);
}

/** Whether a terminal runs no agent, and is past the time that one takes to come up. */
function lostAgent(raw: Raw, agent: boolean, now: number): boolean {
  if (agent || parseStatus(raw.status) !== null) return false;
  return typeof raw.created_ms === "number" && now - raw.created_ms > STARTING;
}

/**
 * Null for a terminal without an address, and for one that ended, unless it
 * is a thread: its terminal is then the record that brings the thread back.
 * `now` is the time of the read, in ms since the epoch.
 */
export function parseTerminal(raw: Raw, now: number): Terminal | null {
  const address = text(raw.address);
  const labels = asRecord(raw.labels);
  const role = text(labels.role);
  const live = raw.state === "live";
  if (!address || (!live && role !== THREAD_ROLE)) return null;
  const agent = asRecord(raw.program).agent === true;
  return {
    address,
    machine: machineOf(address),
    name: text(raw.name),
    title: text(raw.title) ?? "",
    status: parseStatus(raw.status),
    activity: text(asRecord(raw.report).msg),
    since: typeof raw.status_ms === "number" ? raw.status_ms : null,
    agent,
    project: text(labels.project),
    role,
    heading: text(labels.title),
    reported: currentReport(labels, raw.turn),
    resolved: labels.resolved === "true",
    declared: parseDeclared(labels.pulls),
    kit: text(labels.kit),
    live,
    ended: role !== null && (!live || lostAgent(raw, agent, now)),
  };
}
