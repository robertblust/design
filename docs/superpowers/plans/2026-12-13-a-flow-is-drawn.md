# A flow is drawn, the chat widget's part — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A picture of a flow that arrives with its file is drawn in the chat as a process diagram, lanes as strips, in the page's colors, with its elements linked into the model; a picture without a file, or a viewer that fails, is drawn from its Mermaid source as today.

**Architecture:** The chat group ships a second library beside Mermaid, the navigated viewer of bpmn-js with its two stylesheets and its license, unmodified and loaded the first time a picture needs it. `drawFigure` in `assets/chat.js` gains one branch: a picture that carries `xml` goes to the viewer, and every failure on that way falls back to the Mermaid branch that exists. Everything else a picture has today, its caption, its links, Expand, the session, hangs on the same figure.

**Tech Stack:** Plain JavaScript and CSS with no build, `node:test`, Playwright Chromium in the browser tests, bpmn-js 18.33.1 vendored by bytes.

**Spec:** `companygraph/meta-model`, `docs/superpowers/specs/2026-12-12-a-flow-is-drawn-design.md`, "The name in code" and "Part 3: the chat widget draws it". What arrives is "Part 2" there as the MCP server's plan builds it and "Part 4" as the chat server's plan carries it: a `diagram` event with `mermaid`, `nodes` and, for a flow, `xml` and `elements`, each `{ element, id }`.

## Global Constraints

- The mark of the notation stands in no name of ours: no function, variable, class, storage key, string, caption, test name, file name or commit message. The library's files ship under neutral names (Task 1). One place cannot avoid it: the library's own global, which the loader reads once; a comment there says whose name it is. `NOTICE` and the documents name the library by its name, bpmn-js, as they name Mermaid.
- The library's license asks that its logo is neither removed nor changed and stays fully visible, overlapped by nothing. No rule of ours hides, restyles, moves or covers it, and no code of the library is edited: the three files are the upstream bytes, held by sha256.
- The sources hold no word in any language outside `STRINGS`. English is written first; German lands as the placeholder `PROVISIONAL: waits for the translator` and is made by the Translator in Task 6, addressing the reader as the widget's other German strings do, which a test holds.
- No new dependency, no build step, nothing fetched from another host: a browser test fails on any request that leaves the page's origin and on any refusal of the page's content security policy.
- A picture without `xml` is drawn exactly as today. `test/chat-diagram.test.mjs` passes unchanged but where this plan names a line.
- Commits: `--author "Implementer <implementer@blust.ch>"`, a subject that is a sentence in plain words, a prose body, one line beginning `Verified:` naming what ran and passed, then `Process: Delivery`, `Phase: Implement`, `Track: Code` and `Co-Authored-By` with no blank line between them. The German is the Translator's, `Track: Prose`. This plan's own commit is the Planner's, `Phase: Plan`.
- `export PATH=/opt/homebrew/bin:$PATH` before any command. Before each commit: `npm test`, `sh conventions/conventions-format`, `sh conventions/conventions-check`. A local server a test or a look starts is stopped by the PID it was started with, never by a pattern.
- Nothing is merged, tagged, released or re-pinned without the owner's word. No site moves in this plan.

## Review Focus

1. A file the viewer cannot open, a viewer that does not load and an event with no `xml` must each end in the Mermaid picture, with no error shown and no empty box. Pinned in Task 2.
2. The logo must be in the picture, the library's own, and stand out from what is behind it in the light and the dark theme, in the column and in the dialog. Pinned in Task 2 and Task 3.
3. A theme switch while a flow is on screen must recolor it without losing its links, its place in the answer or its fit. Pinned in Task 2.
4. In the column the page must still scroll with the wheel over a flow, and the picture must not move under a drag; in the dialog the wheel zooms and a drag pans. Pinned in Task 3.
5. A conversation with many flows must not lose itself when the session's storage is full: the oldest pictures give up their files first and are drawn from their Mermaid source. Pinned in Task 4.

---

## Worktree

`~/git/robertblust/design-a-flow-is-drawn`, branch `a-flow-is-drawn`, cut from `main`; `sh conventions/conventions-sync sync` and `npm ci` once.

Two references outside the repository, to read and never to copy into the tree: the hand-made page the look was chosen from, `~/git/companygraph/meta-model/dist/research/flow-picture-mock/index.html` (its lines 488 to 530 drive the viewer and color it from tokens), and the example's flows as files, `verify/fixtures/flows/*.bpmn` in `companygraph/meta-model` at `v0.102.0`.

---

### Task 1: The viewer ships in the chat group and opens a file under the sites' policy

The spec asks that this is checked first, before anything else is built.

**Files:**

- Create, from the npm tarball `bpmn-js-18.33.1.tgz` (sha256 `e618c3594a2b32ec01e8247d4852437d846641adff6c0fe7ca14a4dd08ae7714`), unmodified:

| Upstream file | Ships as | sha256 |
| --- | --- | --- |
| `dist/bpmn-navigated-viewer.production.min.js` | `assets/flow-viewer.min.js` | `906638724912858a3cca33ba81c6243dece74d7be136dad5685e626ada618d75` |
| `dist/assets/diagram-js.css` | `assets/flow-viewer-diagram.css` | `73f990dcd6cd2ed696aa63a3c73822a97f0ea69a221d76ebe6cf24b01111df21` |
| `dist/assets/bpmn-js.css` | `assets/flow-viewer.css` | `a1add5dca479c779a54adda507f26796f4d61a5ae15f6cc14a1b017ff65b4015` |
| `LICENSE` | `assets/flow-viewer.LICENSE.txt` | `5788cf8bd61481776cee1c943595525499a1355c045e9244f92e6c8092c06770` |

- Create: `test/fixtures/flows/` with two of the example's files, copied from the meta-model at `v0.102.0`, and a line in the fixtures' README or header saying where they come from.
- Modify: `lib/groups.mjs` (the `chat` group and its comment), `test/groups.test.mjs` (the sorted list, the `covered` map), `test/assets.test.mjs` (a sha pin for each of the four, as Mermaid's), `NOTICE`, `README.md:32`, `docs/design-system/assets.md` (`## Libraries`), `docs/design-system/README.md:47`.
- Test: `test/chat-flow.test.mjs`, new, a browser test served through `withPolicy()` as `test/chat-diagram.test.mjs` is.

`NOTICE` gets an entry in the form of Mermaid's: the files and the names they ship under, "unmodified", the upstream and its version, the copyright line, the license, and two sentences of its own: that the license asks the logo to stay in every rendered diagram, unchanged and fully visible, and that the bundle carries the MIT packages it is built from (diagram-js, bpmn-moddle, moddle, moddle-xml, saxen, min-dash, min-dom, tiny-svg, ids, inherits-browser) with no notices of its own, so they are named here.

- [ ] **Step 1: The failing browser test**, `the viewer opens a flow's file under the page's policy`: a page with the policy `lib/csp.mjs` gives, the two stylesheets linked and the script loaded from beside the page; the viewer imports one fixture file; no warning comes back; no request leaves the origin; `watchPolicy` saw no refusal; the page holds the library's logo link. And the unit tests the lists above ask for.
- [ ] **Step 2:** They fail on files that are not there.
- [ ] **Step 3:** Add the four files, check each sha256 against the table, and fill the lists. If the policy refuses anything the viewer does, stop: the cure is a decision for the owner, not a wider policy.
- [ ] **Step 4:** The commands of the Global Constraints.
- [ ] **Step 5:** Commit, subject `The chat group carries a viewer for a flow's file`.

---

### Task 2: A picture that carries a file is drawn by the viewer

It waits for a fixture that is the real answer: the MCP server's `steps` answer over the example, with `file: true`, captured at the server's release that has the shape and added to `test/fixtures/diagrams.json` with a note of the release. Until that release exists, stop after Task 1 and say so.

**Files:** `assets/chat.js` (`drawFigure`, a loader beside `loadMermaid`, the `data-theme` observer's redraw), `assets/chat.css`, `test/chat-flow.test.mjs`, `test/chat.test.mjs` where the stubbed `window` needs the new loader.

**Interfaces:**

- Consumes: `figure(d, fit)` and `drawFigure(fig)`; `loadMermaid()` as the pattern; `tokenReader(box)`; the event `d` with `d.xml` a string and `d.elements` an array.
- Produces: `loadViewer(): Promise`, which adds the two stylesheets and the script from beside `chat.js` once and resolves with the library's constructor; `drawFlow(fig): Promise<boolean>`, false where it could not draw; `drawFigure` calls `drawFlow` where `d.xml` is a string and goes on to the Mermaid branch where it gives false.

What it does: the viewer is made in the figure's box and imports the file. A rejected import, a load that fails, or a warning list that is not empty and names an element the viewer did not draw, gives false; the box is emptied before the fallback draws. The picture is fitted to the box's width, in every case, also where it is the answer's only picture. Colors: the renderer's default fill, stroke and label color are the page's tokens for a raised surface, a line and ink, read with `tokenReader` when the picture is drawn; on a change of `data-theme` the figure is drawn again from its file, as Mermaid figures are from their source. The file is never changed.

The logo: where the page's theme is dark, a plate in the light theme's ground color lies behind the logo, a little larger than it, as an element before it in the box and under it in the stacking order; it covers nothing of the logo and changes nothing of it. In the light theme there is no plate.

- [ ] **Step 1: Failing browser tests:** `a picture with a file is drawn by the viewer` (the box holds the viewer's canvas with a shape for every element of the fixture that stands for a step, and no Mermaid svg); `a picture without a file, a file the viewer refuses and a viewer that does not load are drawn from their Mermaid source` (three cases, each ending in the picture `test/chat-diagram.test.mjs` expects for that source, and in no message); `a flow is fitted to the column` (the canvas is no wider than the box at two column widths); `a theme switch recolors a flow` (a stroke of one shape is the light token before and the dark token after, and the shape count is the same); `the logo is the library's, in the picture, and stands out in both themes` (the link's `href`, its svg unchanged against the one the library draws on a bare page, its box inside the figure's, nothing of ours over it at its center and corners by `elementsFromPoint`, and a contrast of at least 3 to 1 between its color and what is behind it in each theme).
- [ ] **Step 2:** They fail on a Mermaid picture where a viewer's is expected.
- [ ] **Step 3:** Build it.
- [ ] **Step 4:** The focused test, then the commands of the Global Constraints.
- [ ] **Step 5:** Commit, subject `A flow that comes with its file is drawn as a process diagram`.

---

### Task 3: Its elements link, it expands, and its file can be saved

**Files:** `assets/chat.js`, `assets/chat.css`, `test/chat-flow.test.mjs`.

- Links: each entry of `d.elements` whose `element` the viewer drew becomes a link into the model with `nodeHref` and the click that opens the graph today; its name takes the link color. An element the viewer did not draw is skipped. A gateway, which is in no `elements`, is no link.
- In the column the picture is still: the wheel scrolls the page and a drag moves nothing. Find how the library turns its wheel, drag and keyboard handling off in its own configuration or modules, in the tarball's `lib/` and `README`, and use that; do not catch its events from outside.
- Expand: `expandFigure` opens the shared dialog as today. A flow is drawn there by a viewer of its own with its zoom and pan on, fitted on opening; the widget's zoom controls are not shown for it. Closing the dialog leaves the column's picture as it was.
- The logo in the dialog: it stays as the library places it. Its click opens the library's own notice on the page, which a modal dialog covers; say so in the pull request, and change nothing of the library's to cure it.
- Under the picture, beside Expand, a link `Save the file` (`STRINGS.*.diagram.save`) that saves `d.xml` under the flow's title as a file name, lower case, words joined by `-`, with the extension the standard gives such files; where the title gives no name, `flow`.

- [ ] **Step 1: Failing browser tests:** `an element of a flow is a link into the model and a gateway is none`; `in the column the wheel scrolls the page and a drag moves nothing` (the page's scroll position changes, the viewer's viewbox does not); `expanded, a flow zooms with the wheel and pans with a drag, and the widget's zoom is not shown`; `closing the dialog leaves the picture in the column`; `the logo stands out in the dialog in both themes`; `the file is saved under the flow's name` (the download's name and its bytes, which are `d.xml`).
- [ ] **Step 2:** They fail on links, controls and a download that are not there.
- [ ] **Step 3:** Build it.
- [ ] **Step 4:** The focused test, then the commands of the Global Constraints.
- [ ] **Step 5:** Commit, subject `A flow links into the model, opens large and can be saved`.

---

### Task 4: A flow is kept for the session as its file

**Files:** `assets/chat.js` (the two session stores and `keep()`), `test/chat.test.mjs`, `test/chat-flow.test.mjs`.

A Mermaid picture is kept as its drawing in the store `chat-pictures`. A flow is not: its turn in the store `chat` already holds the event with `xml`, `elements` and `nodes`, and the picture is drawn again from that. Where keeping the conversation fails because the storage is full, `keep()` takes `xml` and `elements` off the oldest picture that still has them and tries again, until it fits or none is left, and only then gives up as it does today. A picture that lost its file is drawn from its Mermaid source.

- [ ] **Step 1: Failing tests:** `a flow comes back after a reload, drawn from its file` (browser); `a flow's drawing is not kept among the pictures` (the store holds no entry for it); `a full store costs the oldest flows their files and keeps the conversation` (a stubbed storage that refuses above a size: the conversation is kept, the newest flow has its file, the oldest has none and draws as Mermaid).
- [ ] **Step 2:** They fail on a picture that is not there after the reload and on a conversation that is lost.
- [ ] **Step 3:** Build it.
- [ ] **Step 4:** The focused tests, then the commands of the Global Constraints.
- [ ] **Step 5:** Commit, subject `A flow is kept for the session as its file`.

---

### Task 5: The words, in English

**Files:** `assets/chat.js` (`STRINGS.en.diagram`, `STRINGS.de.diagram` with placeholders, `tryPick`, `tryRows`, `NAMED_TYPES`), `test/chat.test.mjs`, `test/chat-diagram.test.mjs` where it pins the caption of the software pack's picture.

- Captions: `steps` is "Flow". `flow`, the software pack's picture of an aggregate, becomes "Commands and events".
- Reading line for `steps`: "Read it left to right. A diamond is where the path splits or comes together, and a dashed line is a message." The reading line of `flow` keeps its words.
- `save`: "Save the file".
- A question to try, shown where the site's model holds a flow: the ask "Show me the flow {name}" and the promise "its steps in their lanes, and where the path splits". `NAMED_TYPES` gains `"flow"`, so the row can name one; the test that pins that source line changes with it.
- The row that asks for a process promises "its phases, the loops back included" where it promised its steps as a flow.

- [ ] **Step 1: Failing tests** for each string, for the row appearing with a flow in the model and not without, and for the placeholder standing in German for every string this task adds or changes.
- [ ] **Step 2:** They fail on the old captions and the missing row.
- [ ] **Step 3:** Write the strings. The test that stays red until the German is made, as the suite has it for a placeholder, is left red by this commit, and the commit says so.
- [ ] **Step 4:** The commands of the Global Constraints, with that one test named as the one that waits.
- [ ] **Step 5:** Commit, subject `The chat names a flow and says how to read it`.

---

### Task 6: The German

The Translator, then the editor and the back-reader, as `conventions/TRANSLATOR.md` has it, on the two captions, the reading line, `save`, the new row's two strings and the process row's promise. The word for a flow is the glossary's. If the glossary this repository vendors holds no row for a flow yet, stop and tell the owner: the row is merged in conventions and in no release, and a release there is his. Do not take a word the vendored glossary's process row forbids.

- [ ] The Translator's commit, `Track: Prose`, subject `The chat's words for a flow, in German`; the placeholder test passes; every German string is listed in the pull request for the owner, with what the back-reader flagged.

---

### Task 7: The texts and the hand-off

- [ ] `README.md` (the paragraph on what `npm run design` copies and how a picture behaves), `docs/design-system/assets.md` and the header comment of `assets/chat.js` say what is new: the second library and when it loads, the fallback, the links, Expand, the saved file and what is kept for the session. `decks/recipe.mjs` and `lib/pictures.mjs` stamp `mermaid.min.js` beside `chat.js`; no deck and no build-drawn picture draws a flow, so they stay, and the pull request says so.
- [ ] The commands of the Global Constraints. Commit, subject `The texts say how the chat draws a flow`.
- [ ] Serve one page from this branch that draws the fixture's flow in both themes, on the machine's address in the local network, and give the owner the address; stop the server by its PID when he has looked. Push, `gh pr create`, and stop. The description lists what was held, the one known limit, the logo's notice under the dialog, the German strings, and that the release and the sites' move are the owner's.
