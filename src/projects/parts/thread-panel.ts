import { div, type AsyncContext, type Context, type Element, type FocusHandle, type KeyEvent } from "gpui-kit";
import { ScrollHandle, v_flex } from "gpui-base";
import { nextCommand, setAgentOrder } from "herdr";
import { actionOf, commandOn } from "../../kit/commands";
import { reportFailure, reportFailureOf } from "../../kit/notices";
import { attemptSync } from "../../kit/result";
import { offerListKeyboard, takenFrom } from "../host/list-keyboard";
import { focusOrchestrator, openThread } from "../host/navigation";
import { openPullRequest, openReview, openThreadMenu } from "../host/overlays";
import { syncLayout } from "../host/panel";
import { readScene } from "../host/snapshot";
import { isStepping, takeStep } from "../host/thread-steps";
import { MOD } from "../mod";
import { LIST_COMMANDS, listCommand, TAKE_LIST, type ListCommand } from "../model/commands";
import {
  childOf,
  groupStopKey,
  steppedStop,
  stopAfterFold,
  stopAt,
  stopInGroup,
  stopOfThread,
  stopsOf,
  threadStopKey,
  type Stop,
} from "../model/list-cursor";
import { leadOf, type Project } from "../model/projects";
import { isWaiting } from "../model/status";
import { agentOrder, groupThreads, type ThreadGroup } from "../model/thread-order";
import { projectThreads, stepsOf, type Step, type Thread } from "../model/threads";
import { threadRow } from "../view/rows";
import type { Part } from "../../ui/part";
import { heading, readTheme, TEXT, type Theme } from "../../ui/ui";

/** How often the rows' ages are drawn again. */
const AGE_REFRESH = 60_000;

/** What the panel says in place of a list that has no thread. */
function emptyText(shown: Project | null): string {
  if (!shown) return "Pick a project on the left.";
  const lead = leadOf(shown);
  if (lead && isWaiting(lead)) return "No thread yet. The orchestrator waits on you, in the middle.";
  return "No thread yet. Ask the orchestrator for some work.";
}

/**
 * The Threads tab of the right panel: the shown project's threads, grouped by
 * whose move it is. It can take the keyboard: its keys then move over the
 * rows and act on the row they are on (`LIST_COMMANDS`).
 */
export class ThreadPanel implements Part {
  private readonly folded = new Set<string>(["resolved"]);
  private hovered: string | null = null;
  /** The agent order last given to Herdr, as one word. */
  private order = "";
  private readonly handle: FocusHandle;
  /** Takes back what the list offered to the other copies of the mod. */
  private readonly withdraw: () => void;
  private readonly scroll = ScrollHandle.new();
  /** The stop that the keyboard is on, by its key. It shows only while the list has the keyboard. */
  private cursor: string | null = null;
  /** The place of that stop from the top: the keyboard stays there when its stop leaves the list. */
  private place = 0;
  /** The groups of the list as last drawn: a key acts on what the person sees. */
  private groups: readonly ThreadGroup[] = [];
  /** What each command of the list does. It gives true when it did something: its key then goes no further. */
  private readonly commands: Readonly<Record<ListCommand, (cx: Context) => boolean>> = {
    "list-down": (cx) => this.move(1, cx),
    "list-up": (cx) => this.move(-1, cx),
    "list-open": (cx) => this.open(cx),
    "list-resolve": (cx) => this.onThread((thread) => this.step(thread, stepsOf(thread)[0], cx)),
    "list-review": () => this.onThread(openReview),
    "list-pull-request": (cx) => this.onThread((thread) => openPullRequest(thread, cx)),
    "list-leave": () => this.leave(),
  };

  constructor(cx: AsyncContext) {
    this.handle = cx.focus_handle();
    cx.timer.every(AGE_REFRESH, (tick) => tick.notify());
    reportFailureOf("Could not update the layout", syncLayout);
    this.withdraw = offerListKeyboard(() => this.handle.is_focused());
    cx.spawn((task) => this.listen(task));
  }

  render(): Element {
    const colors = readTheme();
    const { snapshot, shown } = readScene();
    const now = Date.now();
    const groups = groupThreads(shown ? projectThreads(snapshot, shown) : []);
    const threads = groups.flatMap((group) => group.threads);
    this.groups = groups;
    this.publishOrder(agentOrder(snapshot.agents, threads));
    const on = this.handle.is_focused() ? this.settle() : null;
    const list = v_flex()
      .id("threads")
      .size_full()
      .min_h(0)
      .px(8)
      .pb(8)
      .bg(colors.chrome)
      .text_size(TEXT.title)
      .overflow_y_scrollbar()
      .track_scroll(this.scroll)
      // A press that goes no further: a click in the list folds a group or opens a thread, and moves no keyboard.
      .on_mouse_down("left", (_event, cx) => cx.stop_propagation())
      .children(groups.flatMap((group) => this.group(colors, group, now, on)))
      .when(threads.length === 0, (el) =>
        el.child(div().px(8).pt(12).text_size(TEXT.label).text_color(colors.muted).child(emptyText(shown))),
      );
    return div()
      .id("thread-list")
      .size_full()
      .min_h(0)
      .track_focus(this.handle)
      .on_key_down((event, cx) => this.onKey(event, cx))
      .child(list);
  }

  /** Called once when the list goes: no other copy can give it the keyboard then. */
  close(): void {
    this.withdraw();
  }

  private group(colors: Theme, group: ThreadGroup, now: number, on: string | null): Element[] {
    const open = !this.folded.has(group.id);
    const head = heading(colors, {
      id: group.id,
      label: group.label,
      count: group.threads.length,
      fold: { open, onToggle: (cx) => this.toggleFold(group.id, cx) },
      active: on === groupStopKey(group.id),
    });
    return open ? [head, ...group.threads.map((thread) => this.row(colors, thread, now, on))] : [head];
  }

  private row(colors: Theme, thread: Thread, now: number, on: string | null): Element {
    const { tab } = thread;
    return threadRow(
      colors,
      thread,
      {
        hovered: this.hovered === thread.key,
        stepping: isStepping(thread),
        cursor: on === threadStopKey(thread),
        now,
      },
      {
        onOpen: (cx) => this.openThread(thread, cx),
        onHover: (hovered, cx) => this.hover(thread.key, hovered, cx),
        onStep: (step, cx) => this.step(thread, step, cx),
        ...(tab && { onMenu: () => openThreadMenu(tab) }),
      },
    );
  }

  /** Opens a thread. One whose session ended gets its session back: its terminal shows no Claude to talk to. */
  private openThread(thread: Thread, cx: Context): void {
    if (thread.ended) this.step(thread, "resume", cx);
    else openThread(thread);
  }

  /** Takes a step of the thread. The row shows a spinner while it runs, in place of the buttons under the pointer. */
  private step(thread: Thread, step: Step, cx: Context): void {
    void takeStep(thread, step);
    this.hover(thread.key, false, cx);
  }

  /** Herdr's agent shortcuts follow the list: it is told the order when that order changes. */
  private publishOrder(order: readonly string[]): void {
    const word = order.join(" ");
    if (word === this.order) return;
    this.order = word;
    setAgentOrder([...order]);
  }

  private hover(key: string, hovered: boolean, cx: Context): void {
    const next = hovered ? key : this.hovered === key ? null : this.hovered;
    if (next === this.hovered) return;
    this.hovered = next;
    cx.notify();
  }

  /** Folds a group, or opens it. A group that folds over the row with the keyboard keeps the keyboard, on its heading. */
  private toggleFold(id: string, cx: Context): void {
    if (!this.folded.delete(id)) {
      this.cursor = stopAfterFold(this.groups, id, this.cursor);
      this.folded.add(id);
    }
    cx.notify();
  }

  /** The places that the keyboard stops on, in the list as last drawn. */
  private stops(): Stop[] {
    return stopsOf(this.groups, this.folded);
  }

  /** The stop that the keyboard is on. */
  private at(): Stop | null {
    return stopAt(this.stops(), this.cursor, this.place);
  }

  /** Keeps the keyboard on a stop of the list as it is now, and gives its key. */
  private settle(): string | null {
    const stops = this.stops();
    const stop = stopAt(stops, this.cursor, this.place);
    this.cursor = stop?.key ?? null;
    this.place = stop ? stops.indexOf(stop) : 0;
    return this.cursor;
  }

  /** Takes the keyboard, on the row of the thread it comes from, else where it was last. */
  private take(from: string | null): void {
    this.cursor = stopOfThread(this.stops(), from) ?? this.at()?.key ?? null;
    this.handle.focus();
    this.reveal();
  }

  /** Scrolls the list to the stop that the keyboard is on. */
  private reveal(): void {
    const child = this.cursor === null ? null : childOf(this.groups, this.folded, this.cursor);
    if (child !== null) this.scroll.scroll_to_item(child);
  }

  /**
   * Hears the commands that Herdr sends as `projects.list-…`: from a key of
   * keys.json, from another program, or from the copy of the mod that gives
   * the list the keyboard. Every copy of the mod gets each command; this one
   * draws again with a context of its own. A command that throws has a bug:
   * a notice says so, and the loop takes the next one.
   */
  private async listen(cx: AsyncContext): Promise<void> {
    for (;;) {
      const name = await nextCommand();
      // A list that was replaced still waits here: this use of `cx` ends its loop before it runs the command.
      cx.notify();
      reportFailure(
        `Could not run ${actionOf(MOD, name)}`,
        attemptSync(() => this.hear(name, cx)),
      );
    }
  }

  /** A command of the list runs only while the list has the keyboard: it is on a row that the person sees lit. */
  private hear(name: string, cx: Context): void {
    const command = listCommand(name);
    if (name === TAKE_LIST) this.take(takenFrom());
    else if (command && this.handle.is_focused()) this.commands[command](cx);
  }

  /** A key that was pressed while the list has the keyboard. */
  private onKey(event: KeyEvent, cx: Context): void {
    const press = { keystroke: event.keystroke, typed: event.key_char ?? null };
    const command = commandOn(LIST_COMMANDS, press, false, ["list"]);
    if (command && this.run(command.id, cx)) cx.stop_propagation();
  }

  /** Runs a command. False when it did nothing. A command that throws has a bug: a notice says so. */
  private run(command: ListCommand, cx: Context): boolean {
    const ran = attemptSync(() => this.commands[command](cx));
    reportFailure(`Could not run ${actionOf(MOD, command)}`, ran);
    return ran.ok && ran.value;
  }

  /** Goes one stop down the list, or up. */
  private move(step: 1 | -1, cx: Context): boolean {
    const next = steppedStop(this.stops(), this.at()?.key ?? null, step);
    if (!next) return false;
    this.cursor = next.key;
    this.reveal();
    cx.notify();
    return true;
  }

  /** Opens what the keyboard is on: a thread as a click on its row does, or a folded group. */
  private open(cx: Context): boolean {
    const stop = this.at();
    if (!stop) return false;
    if (stop.kind === "thread") {
      this.openThread(stop.thread, cx);
      return true;
    }
    this.folded.delete(stop.id);
    this.cursor = stopInGroup(this.groups, stop.id);
    this.reveal();
    cx.notify();
    return true;
  }

  /** Does something with the thread that the keyboard is on. Nothing on the heading of a group. */
  private onThread(act: (thread: Thread) => void): boolean {
    const stop = this.at();
    if (stop?.kind !== "thread") return false;
    act(stop.thread);
    return true;
  }

  /** Gives the keyboard back to the orchestrator. False when the project on show has none to take it. */
  private leave(): boolean {
    return focusOrchestrator();
  }
}
