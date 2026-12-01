import { div, type Element } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import type { KeyGroup, KeyRow } from "../kit/commands";
import { formatKey } from "../kit/keys";
import { TEXT, type Theme } from "./ui";

/** The width of the column of keys: room for the two keys of a command, or the two ends of a family with "…". */
const KEYS_WIDTH = 104;
/** How faint the commands of a scope are while it does not apply. */
const AWAY = 0.45;

function keyCap(colors: Theme, keys: string): Element {
  return div()
    .px(6)
    .h(20)
    .flex()
    .flex_none()
    .items_center()
    .rounded(5)
    .border_1()
    .border_color(colors.input)
    .text_color(colors.muted)
    .child(formatKey(keys));
}

/** The keys of a line: each in a cap, a family's two with "…" between, and a word for a command without a key. */
function caps(colors: Theme, row: KeyRow): Element[] {
  if (row.keys.length === 0) return [div().text_color(colors.dim).child("no key")];
  const all = row.keys.map((keys) => keyCap(colors, keys));
  const [first, ...rest] = all;
  if (!row.through || first === undefined) return all;
  return [first, div().text_color(colors.dim).child("…"), ...rest];
}

function line(colors: Theme, row: KeyRow): Element {
  return h_flex()
    .gap(10)
    .items_start()
    .child(h_flex().w(KEYS_WIDTH).flex_none().gap(4).items_center().children(caps(colors, row)))
    .child(div().flex_1().min_w(0).pt(2).text_color(colors.foreground).child(row.title));
}

function group(colors: Theme, keys: KeyGroup): Element {
  const head = div()
    .pb(2)
    .text_size(TEXT.detail)
    .font_medium()
    .text_color(keys.live ? colors.accent : colors.dim)
    .child(keys.live ? keys.title : `${keys.title} · not now`);
  const rows = v_flex()
    .gap(6)
    .child(head)
    .children(keys.rows.map((row) => line(colors, row)));
  return keys.live ? rows : rows.opacity(AWAY);
}

/**
 * The commands of a mod with their keys, for a person to read: one group for
 * each scope. A group whose scope applies now is lit, and the others are
 * faint, so the sheet says what the keys do at this point.
 */
export function keySheet(colors: Theme, id: string, groups: readonly KeyGroup[]): Element {
  return v_flex()
    .id(id)
    .size_full()
    .min_h(0)
    .p(14)
    .gap(14)
    .text_size(TEXT.label)
    .overflow_y_scrollbar()
    .children(groups.filter((keys) => keys.rows.length > 0).map((keys) => group(colors, keys)));
}
