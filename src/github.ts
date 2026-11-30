/** A pull request on its host: its repository, and its number there. */
export interface PullPlace {
  readonly host: string;
  readonly owner: string;
  readonly name: string;
  readonly number: number;
}

/** A pull request's URL as `gh pr create` prints it. */
const PULL_URL = /^https:\/\/([^/\s]+)\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)$/;

export function isPullUrl(word: string): boolean {
  return PULL_URL.test(word);
}

/** Where a pull request is on its host, read from its URL; null for a URL of another form. */
export function placeOf(url: string): PullPlace | null {
  const [, host, owner, name, number] = PULL_URL.exec(url) ?? [];
  return host && owner && name && number ? { host, owner, name, number: Number(number) } : null;
}

/** The host and path a remote URL of git names: `git@host:o/r.git` and `https://host/o/r` both give `host/o/r`. */
function remotePath(url: string): string {
  const bare = url
    .trim()
    .replace(/^[a-z+]+:\/\//i, "")
    .replace(/^[^@/]*@/, "")
    .replace(/\.git\/?$/, "")
    .replace(/\/$/, "");
  return bare.replace(":", "/").toLowerCase();
}

/**
 * Whether a folder holds the repository of a pull request: one of its remotes
 * is that repository. `remotes` is what `git remote -v` prints. A folder of
 * another repository cannot show the pull request's diff.
 */
export function holdsRepository(remotes: string, place: PullPlace): boolean {
  const wanted = `${place.host}/${place.owner}/${place.name}`.toLowerCase();
  return remotes
    .split("\n")
    .map((line) => line.split(/\s+/)[1] ?? "")
    .some((url) => remotePath(url) === wanted);
}
