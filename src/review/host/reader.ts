import { holdsRepository, placeOf, type PullPlace } from "../../kit/github";
import { runProgram } from "../../kit/host";
import { parseJson } from "../../kit/parse";
import { fail, ok, type Outcome, type Result } from "../../kit/result";
import { parseBranchDiff, parseDiff, reviewRange, type BranchDiff } from "../model/diff";
import { DISCUSSIONS_QUERY, parseDiscussions, REPLY_MUTATION, type Discussion } from "../model/discussions";
import type { About } from "../model/draft";
import type { Layer, Place } from "../request";

/** How long the read of a branch's diff may take. */
const DIFF_TIMEOUT = 60_000;
/** What the script takes in place of a branch, to read the folder. */
const FOLDER = "-";

/**
 * Takes a branch, or `-` for the folder, then the refs it may be compared
 * with. Prints the first of those refs that it has a common commit with, then
 * the diff against that commit. For the folder, that is what the branch
 * committed, what is not committed yet, and the files git does not track yet.
 * A branch that is only on the remote is read there. The reads take no lock
 * and write nothing under `.git`.
 */
const DIFF = `cd "$(git rev-parse --show-toplevel)" || exit 1
tip=$1
shift
[ "$tip" = ${FOLDER} ] && tip=
if [ -n "$tip" ] && ! git rev-parse --verify --quiet "$tip^{commit}" >/dev/null; then tip="origin/$tip"; fi
for base in "$@"; do
  fork=$(git merge-base "$base" "\${tip:-HEAD}" 2>/dev/null) || continue
  printf '%s\\n' "$base"
  git --no-optional-locks -c core.quotePath=false diff --no-color --no-ext-diff --no-textconv -M "$fork" \${tip:+"$tip"} -- || exit 1
  [ -n "$tip" ] || git ls-files --others --exclude-standard -z |
    xargs -0 -r -n 1 git -c core.quotePath=false diff --no-color --no-index -- /dev/null
  exit 0
done
echo "this repository has no base branch to compare with" >&2
exit 1`;

/** How long a question to GitHub may take. */
const GITHUB_TIMEOUT = 30_000;
/** How long a look at the folder's remotes may take. */
const REMOTES_TIMEOUT = 10_000;

/** Runs a program in the folder under review, on its machine. */
function inFolder(place: Place, program: string, args: string[], timeout: number): Promise<Result<string>> {
  return runProgram(program, args, { cwd: place.folder, on: place.machine, timeout });
}

/** Asks GitHub's GraphQL API on the host of a pull request, as whoever `gh` is signed in as on the folder's machine. */
function askGitHub(place: Place, host: string, query: string, fields: readonly string[]): Promise<Result<string>> {
  const args = ["api", "graphql", "--hostname", host, "-f", `query=${query}`, ...fields];
  return inFolder(place, "gh", args, GITHUB_TIMEOUT);
}

/** One layer of a branch against its base, read with git in the folder. */
async function readWithGit(place: Place, branch: string, layer: Layer | null): Promise<Result<BranchDiff>> {
  const range = reviewRange(layer, branch);
  const args = ["-c", DIFF, "sh", range.tip ?? FOLDER, ...range.bases];
  const printed = await inFolder(place, "sh", args, DIFF_TIMEOUT);
  return printed.ok ? ok(parseBranchDiff(printed.value)) : printed;
}

/** A pull request read from GitHub, for a folder that holds another repository. Only what it committed shows. */
async function readFromGitHub(place: Place, layer: Layer): Promise<Result<BranchDiff>> {
  const printed = await inFolder(place, "gh", ["pr", "diff", layer.url, "--color=never"], DIFF_TIMEOUT);
  return printed.ok ? ok({ base: layer.base, files: parseDiff(printed.value) }) : printed;
}

/** Whether the folder holds the repository of a pull request: a thread can declare one of another repository. */
async function holds(place: Place, pull: PullPlace): Promise<Result<boolean>> {
  const remotes = await inFolder(place, "git", ["remote", "-v"], REMOTES_TIMEOUT);
  return remotes.ok ? ok(holdsRepository(remotes.value, pull)) : remotes;
}

/**
 * One layer of a branch against its base. The folder's own pull requests are
 * read there with git, so the diff has what is not committed yet. One of
 * another repository is read from GitHub.
 */
export async function readBranchDiff(place: Place, branch: string, layer: Layer | null): Promise<Result<BranchDiff>> {
  const pull = layer && placeOf(layer.url);
  if (!layer || !pull) return readWithGit(place, branch, layer);
  const own = await holds(place, pull);
  if (!own.ok) return own;
  return own.value ? readWithGit(place, branch, layer) : readFromGitHub(place, layer);
}

/** The open discussions of a pull request on GitHub, read with `gh`. None without a pull request. */
export async function readDiscussions(place: Place, layer: Layer | null): Promise<Result<Discussion[]>> {
  const pull = layer && placeOf(layer.url);
  if (!pull) return ok([]);
  const fields = [`owner=${pull.owner}`, `name=${pull.name}`, `number=${pull.number}`];
  const answer = await askGitHub(
    place,
    pull.host,
    DISCUSSIONS_QUERY,
    fields.flatMap((field) => ["-F", field]),
  );
  if (!answer.ok) return answer;
  const read = parseJson(answer.value);
  return read.ok ? ok(parseDiscussions(read.value)) : read;
}

/**
 * Posts an answer on GitHub as a reply in its discussion, in the name of
 * whoever `gh` is signed in as on the folder's machine. The body goes as it
 * is: `-f` takes it as text.
 */
export async function postReply(place: Place, layer: Layer, about: About, body: string): Promise<Outcome> {
  const pull = placeOf(layer.url);
  if (!pull) return fail(`${layer.url} is not the URL of a pull request`);
  const fields = [`discussion=${about.discussion}`, `body=${body}`].flatMap((field) => ["-f", field]);
  const posted = await askGitHub(place, pull.host, REPLY_MUTATION, fields);
  return posted.ok ? posted : fail(`GitHub did not take the reply to @${about.author}: ${posted.error}`);
}
