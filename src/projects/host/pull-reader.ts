import { runProgram } from "../../kit/host";
import {
  afterAnswer,
  isDue,
  pullAnswer,
  pullAsks,
  UNKNOWN,
  type Miss,
  type PullAnswer,
  type PullAsk,
} from "../model/pull-asks";
import { PULL_FIELDS, type Pull } from "../model/pulls";
import { DONE, ok, settle, type Outcome } from "../../kit/result";
import { readScene } from "./snapshot";
import { savePulls } from "./store";
import { projectThreads } from "../model/threads";

/** How long one read of a pull request may take. */
const PULL_TIMEOUT = 20_000;

/** One pull request, read with `gh`. A bug in the reading of one tells nothing: the others of the round still count. */
async function readPull(ask: PullAsk): Promise<PullAnswer> {
  const options = { ...(ask.cwd !== null && { cwd: ask.cwd }), on: ask.on, timeout: PULL_TIMEOUT };
  const read = await settle(async () => {
    const printed = await runProgram("gh", ["pr", "view", ...ask.args, "--json", PULL_FIELDS], options);
    return ok(pullAnswer(printed));
  });
  return read.ok ? read.value : UNKNOWN;
}

/**
 * The reads of the pull requests of every open thread, one round at a time.
 * Each round stores them when one changed. The cache is built from those
 * reads alone, so what a resolved or ended thread had leaves it. What `gh`
 * answered with no pull request is kept from round to round, so that such a
 * question is not asked each time.
 */
export function pullPoll(): () => Promise<Outcome> {
  const misses = new Map<string, Miss>();
  let round = 0;
  const answer = async (ask: PullAsk, known: Pull | null): Promise<Pull | null> => {
    if (!isDue(ask, known, misses.get(ask.key), round)) return known;
    const answered = await readPull(ask);
    if (answered.kind === "none") misses.set(ask.key, { round, branch: ask.branch, since: ask.since });
    if (answered.kind === "pull") misses.delete(ask.key);
    return afterAnswer(answered, known);
  };
  return async () => {
    round++;
    const { snapshot, projects } = readScene();
    const open = projects.flatMap((project) => projectThreads(snapshot, project)).filter((thread) => !thread.resolved);
    const asks = pullAsks(open);
    // A question no thread asks any more is forgotten with its answer.
    for (const key of misses.keys()) if (!asks.some((ask) => ask.key === key)) misses.delete(key);
    const read = await Promise.all(
      asks.map(async (ask) => [ask.key, await answer(ask, snapshot.pulls[ask.key] ?? null)] as const),
    );
    const pulls = Object.fromEntries(read.filter((entry): entry is readonly [string, Pull] => entry[1] !== null));
    savePulls(pulls, snapshot.pulls);
    return DONE;
  };
}
