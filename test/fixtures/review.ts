import type { Layer } from "../../src/review/request";
import { parseDiff, type DiffFile } from "../../src/review/model/diff";
import type { About, Comment } from "../../src/review/model/draft";
import type { Discussion } from "../../src/review/model/discussions";

export const MODIFIED = `diff --git a/src/app.ts b/src/app.ts
index 1111111..2222222 100644
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,4 +1,5 @@ export function app() {
 const a = 1;
-const b = 2;
+const b = 3;
+const c = 4;
 return a;
 }
@@ -20 +21 @@
-old
+new
\\ No newline at end of file
`;

export const ADDED = `diff --git a/notes/to do.md b/notes/to do.md
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/notes/to do.md\t
@@ -0,0 +1,2 @@
+--- a/not a header
+second
`;

export const DELETED = `diff --git a/gone.ts b/gone.ts
deleted file mode 100644
index 4444444..0000000
--- a/gone.ts
+++ /dev/null
@@ -1 +0,0 @@
-bye
`;

export const RENAMED = `diff --git a/old name.ts b/new name.ts
similarity index 100%
rename from old name.ts
rename to new name.ts
`;

export const BINARY = `diff --git a/logo.png b/logo.png
index 5555555..6666666 100644
Binary files a/logo.png and b/logo.png differ
`;

/** The lower layer of a stack, on the main branch. */
export const LAYER: Layer = {
  number: 136,
  url: "https://example.test/o/r/pull/136",
  title: "The lower layer",
  state: "in review",
  base: "main",
  head: "low",
};

export function only(text: string): DiffFile {
  const [file, ...rest] = parseDiff(text);
  if (!file || rest.length > 0) throw new Error("expected one file");
  return file;
}

/** What an answer to the first comment of the discussion `D1` is about. It is for the thread only. */
export const ABOUT: About = {
  author: "ana",
  url: "https://example.test/pull/7#r1",
  discussion: "D1",
  post: "none",
};

export function comment(fields: Partial<Comment> & Pick<Comment, "path" | "line">): Comment {
  return { side: "new", start: null, code: "", body: "Fix this.", about: null, ...fields };
}

export function discussion(fields: Partial<Discussion> & Pick<Discussion, "path" | "line">): Discussion {
  const remarks = [{ author: "ana", body: "Rename this.", url: "https://example.test/pull/7#r1" }];
  return { id: "D1", side: "new", start: null, outdated: false, remarks, ...fields };
}
