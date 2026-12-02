import { div, svg, type Color, type Context, type Element } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme } from "herdr";
import type { Status } from "herdr";

const COLOR_NAMES = [
  "background",
  "chrome",
  "popover",
  "raised",
  "selected",
  "hover",
  "border",
  "input",
  "foreground",
  "muted",
  "dim",
  "accent",
  "solid",
  "solid_foreground",
  "blocked",
  "working",
  "done",
  "ansi1",
  "ansi2",
  "ansi3",
  "ansi4",
  "ansi5",
  "ansi6",
] as const;

export type Theme = Readonly<Record<(typeof COLOR_NAMES)[number], Color>>;

export type Handler = (cx: Context) => void;

function isColor(value: unknown): value is Color {
  return typeof value === "string" && value.startsWith("#");
}

/** The theme's colors that this mod draws with. Every Herdr theme names them all. */
export function readTheme(): Theme {
  const all: Record<string, unknown> = theme();
  const colors = COLOR_NAMES.map((name) => {
    const color = all[name];
    if (!isColor(color)) throw new Error(`the theme has no color "${name}"`);
    return [name, color] as const;
  });
  return Object.fromEntries(colors) as Theme;
}

/** An icon of the shipped sidebar, by name. */
export function chromeIcon(name: string): string {
  return `mods/workspace-chrome/${name}.svg`;
}

/** The four sizes of the layout's text, in px at zoom 1. */
export const TEXT = { title: 13, label: 12, detail: 11, badge: 10.5 } as const;

const MARK = 14;

/** The room every mark of a row takes, so that the rows' texts line up. */
export function markBox(mark?: Element): Element {
  const box = div().size(MARK).flex_none().flex().items_center().justify_center();
  return mark ? box.child(mark) : box;
}

/** A text that takes the room its line has left, and ends in "…" when that is too little. */
export function fitted(text: string, tone: Color): Element {
  return div().flex_1().min_w(0).truncate().text_color(tone).child(text);
}

/** A line under the first line of a row or a header, for its smaller text. */
export function detailLine(): Element {
  return h_flex().h(16).min_w(0).gap(3).items_center().text_size(TEXT.detail);
}

/**
 * A detail line in two tones: what stands out, then the rest after a dot.
 * Either part may be missing. The rest gives way first when the line is short.
 */
export function toneLine(colors: Theme, strong: string | null, rest: string | null): Element {
  const line = optional(detailLine(), strong, (el, text) =>
    el.child(div().min_w(0).truncate().text_color(colors.foreground).child(text)),
  );
  return optional(line, rest, (el, text) => el.child(fitted(strong === null ? text : `· ${text}`, colors.muted)));
}

/** The spinner of work under way, as Herdr's own agent list draws it. */
export function spinner(colors: Theme, size: number): Element {
  return svg(chromeIcon("spinner")).size(size).flex_none().text_color(colors.working).spin(900);
}

/** A count in a pill: on a fill, or in an outline for one that is quieter. */
export function countPill(colors: Theme, amount: number, fill: Color | null): Element {
  const face = div().px(5).h(16).flex().flex_none().items_center().rounded(8).text_size(TEXT.badge).font_semibold();
  const toned = fill
    ? face.bg(fill).text_color(colors.background)
    : face.border_1().border_color(colors.input).text_color(colors.muted);
  return toned.child(String(amount));
}

/** A tab of a strip: lit while it is the one on show. */
export function tabFace(colors: Theme, id: string, active: boolean): Element {
  return h_flex()
    .id(id)
    .h(26)
    .px(10)
    .gap(6)
    .items_center()
    .rounded(7)
    .cursor_pointer()
    .when(active, (el) => el.bg(colors.selected))
    .text_color(active ? colors.foreground : colors.muted)
    .hover((style) => style.bg(colors.hover));
}

/** The face of a field the person types in. The caller gives its size. */
export function fieldFace(colors: Theme, field: Element, invalid = false): Element {
  return field
    .rounded(8)
    .border_1()
    .border_color(invalid ? colors.blocked : colors.input)
    .bg(colors.background)
    .text_size(12.8)
    .text_color(colors.foreground);
}

/** The glyph of a review: on the button that opens one, and on a thread that is ready for one. */
export const REVIEW_ICON = chromeIcon("git-compare");

/**
 * A session's state, in the shapes of Herdr's own agent list, so that no state
 * is told by its color alone: a spinner while it works, "!" when it needs the
 * person, a dot for a turn that ended unseen, a ring for idle, a blank for none.
 */
export function statusMark(colors: Theme, status: Status | null): Element {
  if (status === null) return markBox();
  if (status === "working") return markBox(spinner(colors, 12));
  if (status === "blocked") {
    return markBox()
      .rounded(4)
      .bg(`${colors.blocked}26`)
      .text_size(TEXT.badge)
      .font_bold()
      .text_color(colors.blocked)
      .child("!");
  }
  const dot = div().size(7).rounded(4);
  return markBox(status === "idle" ? dot.border(1.5).border_color(colors.dim) : dot.bg(colors.done));
}

export interface IconButton {
  readonly id: string;
  readonly icon: string;
  readonly tip: string;
  readonly active?: boolean;
  /** Set for a button inside a row of a list. */
  readonly small?: boolean;
  readonly onClick: Handler;
}

/** The sizes of a button with an icon: a regular one, and a small one for a row of a list. */
export const ICON_BUTTON = {
  regular: { box: 24, icon: 14, corner: 6 },
  small: { box: 22, icon: 13, corner: 5 },
} as const;

/** Makes a face a button: it says what it does, and a press or a click on it goes no further. */
function asButton(face: Element, tip: string, onClick: Handler): Element {
  return face
    .tooltip(tip)
    .on_mouse_down("left", (_event, cx) => cx.stop_propagation())
    .on_click((_event, cx) => {
      cx.stop_propagation();
      onClick(cx);
    });
}

export function iconButton(colors: Theme, button: IconButton): Element {
  const size = ICON_BUTTON[button.small ? "small" : "regular"];
  const face = div()
    .id(button.id)
    .size(size.box)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded(size.corner)
    .when(button.active === true, (el) => el.bg(colors.selected))
    .text_color(button.active ? colors.foreground : colors.muted)
    .hover((style) => style.bg(colors.hover).text_color(colors.foreground))
    .child(svg(button.icon).size(size.icon));
  return asButton(face, button.tip, button.onClick);
}

export interface LabelButton {
  readonly id: string;
  readonly label: string;
  readonly tip: string;
  /** An icon before the label. */
  readonly icon?: string;
  /** Set for the button a person uses most: it is drawn on a fill, in the size of a label. */
  readonly raised?: boolean;
  readonly onClick: Handler;
}

/** A button that says what it does in a word, as high as an icon button. */
export function labelButton(colors: Theme, button: LabelButton): Element {
  const face = h_flex()
    .id(button.id)
    .h(ICON_BUTTON.regular.box)
    .px(8)
    .gap(5)
    .flex_none()
    .items_center()
    .rounded(ICON_BUTTON.regular.corner)
    .font_medium()
    .text_size(button.raised ? TEXT.label : TEXT.detail)
    .text_color(button.raised ? colors.foreground : colors.muted)
    .when(button.raised === true, (el) => el.bg(colors.raised))
    .hover((style) => style.bg(colors.hover).text_color(colors.foreground));
  const iconed = optional(face, button.icon, (el, icon) =>
    el.child(svg(icon).size(ICON_BUTTON.small.icon).flex_none()),
  );
  return asButton(iconed.child(button.label), button.tip, button.onClick);
}

export interface Heading {
  readonly id: string;
  readonly label: string;
  readonly count?: number;
  /** Set for a heading that folds its section. */
  readonly fold?: { readonly open: boolean; readonly onToggle: Handler };
  /** A button at the right end, such as "new". */
  readonly action?: IconButton;
  /** Set for the heading that the keyboard is on. */
  readonly active?: boolean;
}

/** The fill of what the keyboard has picked: a line of a diff, a row of a list. */
export function pickedFill(colors: Theme): Color {
  return `${colors.accent}26`;
}

/**
 * The edge of a row of a list that the keyboard can be on, one wide: in the
 * accent color on the row it is on, as the pane with the keyboard has, else
 * not seen. The fill alone looks as the row under the pointer does.
 */
export function pickedEdge(colors: Theme, on: boolean): Color {
  return on ? colors.accent : `${colors.accent}00`;
}

export function heading(colors: Theme, props: Heading): Element {
  const label = props.count === undefined ? props.label : `${props.label} · ${props.count}`;
  const bar = h_flex()
    .id(props.id)
    .px(7)
    .h(30)
    .flex_none()
    .gap(5)
    .items_center()
    .rounded(8)
    .border_1()
    .border_color(pickedEdge(colors, props.active === true))
    .when(props.active === true, (el) => el.bg(pickedFill(colors)))
    .text_size(TEXT.detail)
    .font_medium()
    .text_color(colors.dim)
    .child(label);
  const folding = optional(bar, props.fold, (el, fold) =>
    el
      .cursor_pointer()
      .hover((style) => style.text_color(colors.foreground))
      .on_click((_event, cx) => fold.onToggle(cx))
      .child(
        svg(chromeIcon(fold.open ? "chevron-down" : "chevron-right"))
          .size(11)
          .flex_none(),
      ),
  );
  return optional(folding.child(div().flex_1()), props.action, (el, action) => el.child(iconButton(colors, action)));
}

export interface TextButton {
  readonly id: string;
  readonly label: string;
  readonly primary?: boolean;
  /** Set for a choice that cannot be taken now: it is drawn quiet and takes no click. */
  readonly disabled?: boolean;
  readonly onClick: Handler;
}

export function textButton(colors: Theme, button: TextButton): Element {
  // A choice that cannot be taken has no fill of its own, also the main one: a faint fill is still the brightest
  // box of its row, with words that are hard to read on it.
  const filled = button.primary === true && !button.disabled;
  const words = button.disabled ? colors.dim : colors.foreground;
  const face = h_flex()
    .id(button.id)
    .h(32)
    .px(14)
    .items_center()
    .rounded(8)
    .border_1()
    .border_color(filled ? colors.solid : colors.input)
    .bg(filled ? colors.solid : colors.raised)
    .text_color(filled ? colors.solid_foreground : words)
    .text_size(TEXT.label)
    .font_medium()
    .child(button.label);
  if (button.disabled) return face;
  return face
    .cursor_pointer()
    .hover((style) => style.opacity(0.88))
    .on_click((_event, cx) => button.onClick(cx));
}

/** Buttons in a row, at its right end. */
export function buttonRow(colors: Theme, buttons: readonly TextButton[]): Element {
  return h_flex()
    .gap(8)
    .justify_end()
    .children(buttons.map((button) => textButton(colors, button)));
}

export interface MenuItem {
  readonly id: string;
  readonly icon: string;
  readonly label: string;
  readonly onClick: Handler;
}

export function menuItem(colors: Theme, item: MenuItem): Element {
  return h_flex()
    .id(item.id)
    .h(31)
    .px(8)
    .gap(9)
    .rounded(7)
    .items_center()
    .text_color(colors.foreground)
    .cursor_pointer()
    .hover((style) => style.bg(colors.hover))
    .on_click((_event, cx) => item.onClick(cx))
    .child(svg(item.icon).size(14).flex_none().text_color(colors.muted))
    .child(div().flex_1().child(item.label));
}

/** Adds what `add` makes of `value` to the element, when there is a value. */
export function optional<T>(
  el: Element,
  value: T | null | undefined,
  add: (el: Element, value: T) => Element,
): Element {
  return value === null || value === undefined ? el : add(el, value);
}
