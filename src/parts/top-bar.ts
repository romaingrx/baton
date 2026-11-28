import { div, type Element } from "gpui-kit";
import { readTheme } from "../ui";
import type { Part } from "./part";

/** The strip over the project list: it drags the window, and leaves its room to the window buttons of macOS. */
export const topBar: Part = {
  render(): Element {
    return div().size_full().bg(readTheme().chrome);
  },
};
