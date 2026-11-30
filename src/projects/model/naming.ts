import { stripGlyph } from "../../kit/text";
import type { Seat } from "./seats";
import type { Terminal } from "./terminal";

/** The name someone gave a session in Herdr: its pane's name, else the name of the tab it owns. */
function givenName(seat: Seat): string | null {
  if (seat.pane.name) return seat.pane.name;
  // Herdr names a new tab after the program it starts: that is not a name someone gave.
  const tab = seat.home?.tab;
  return tab?.named && tab.name !== seat.pane.program.name ? tab.name : null;
}

/** The name a session has by itself: the title its orchestrator gave it, then what the terminal says. */
function ownName(terminal: Terminal): string {
  return terminal.heading ?? terminal.name ?? (stripGlyph(terminal.title) || terminal.address);
}

/** The name of a session, for every place that shows one. A name given in Herdr wins. */
export function sessionTitle(terminal: Terminal, seat: Seat | undefined): string {
  return (seat && givenName(seat)) ?? ownName(terminal);
}
