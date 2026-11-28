import { setShared } from "herdr";
import { runProgram } from "./host";
import { afterAnswer, isDue, pullAnswer, pullAsks, type Miss, type PullAnswer, type PullAsk } from "./pull-asks";
import { PULL_FIELDS, type Pull } from "./pulls";
import { DONE, settle, type Outcome } from "./result";
import { PULLS, readScene } from "./snapshot";
import { projectThreads } from "./threads";

/** How long one read of a pull request may take. */
const PULL_TIMEOUT = 20_000;

/** One pull request, read with `gh`. A bug in the reading of one tells nothing: the others of the round still count. */
async function readPull(ask: PullAsk): Promise<PullAnswer> {
  const options = { ...(ask.cwd !== null && { cwd: ask.cwd }), on: ask.on, timeout: PULL_TIMEOUT };
  return pullAnswer(await settle(() => runProgram("gh", ["pr", "view", ...ask.args, "--json", PULL_FIELDS], options)));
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
    if (answered.kind === "none") misses.set(ask.key, { round, branch: ask.branch });
    if (answered.kind === "pull") misses.delete(ask.key);
    return afterAnswer(answered, known);
  };
  return async () => {
    round++;
    const { snapshot, projects } = readScene();
    const open = projects.flatMap((project) => projectThreads(snapshot, project)).filter((thread) => !thread.resolved);
    const read = await Promise.all(
      pullAsks(open).map(async (ask) => [ask.key, await answer(ask, snapshot.pulls[ask.key] ?? null)] as const),
    );
    const pulls = Object.fromEntries(read.filter(([, pull]) => pull !== null));
    if (JSON.stringify(pulls) !== JSON.stringify(snapshot.pulls)) setShared(PULLS, pulls);
    return DONE;
  };
}
