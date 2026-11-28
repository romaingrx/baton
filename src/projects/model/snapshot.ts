import type { AgentInfo, PaneInfo, SpaceInfo } from "herdr";
import type { Pulls } from "./pulls";
import type { Terminal } from "./terminal";

/** What the app reports, read once per render. */
export interface Snapshot {
  readonly spaces: readonly SpaceInfo[];
  readonly panes: readonly PaneInfo[];
  readonly agents: readonly AgentInfo[];
  readonly terminals: readonly Terminal[];
  readonly pulls: Pulls;
  /** The address of the terminal that has the keyboard. */
  readonly focused: string | null;
}
