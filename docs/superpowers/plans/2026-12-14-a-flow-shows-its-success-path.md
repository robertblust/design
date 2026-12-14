# A flow shows its success path — the widget's part

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A flow drawn from its file shows its success path as a green line with green borders on its steps, in the column and in the full-screen dialog, and the dialog carries a switch, kept in local storage, that turns the path off and on.

**Architecture:** The chat server sends `success` with a flow's `diagram` event (chat-server #176): `ways`, and with the file `elements`, the file's ids on the path. After the viewer has drawn a flow, `chat.js` marks each drawn element whose id is in `success.elements` with a class and gives each marked line a green copy of its arrowhead; `chat.css` colors what is marked, so a theme change recolors it with no redraw. A switch in the dialog's head sets one attribute on the page's root and keeps it in local storage; the rules color nothing while it says off. The viewer's script, its stylesheets and the file stay as they are.

**Tech Stack:** browser JavaScript in `assets/chat.js` and CSS in `assets/chat.css`, the vendored bpmn-js viewer, `node:test` with Playwright's Chromium.

**Spec:** companygraph/meta-model `docs/superpowers/specs/2026-12-14-a-flow-shows-its-success-path-design.md`, sections “The look” and “The switch”, as the owner decided them: B (a green line and green step borders), the switch in the full-screen view, on by default, kept in local storage as the widget's other settings are.

## Global Constraints

- The green is the terminal's `--t-good`, the green of an answer's rail: `#2E7A45` light, `#86C79A` dark, read where the picture stands.
- A marked sequence flow: stroke `--t-good`, width `3px`, its arrowhead filled and stroked `--t-good`. A marked task, sub-process or call (`rect`) and a marked gateway (`polygon`): stroke `--t-good`, width `2.5px`. A marked event (`circle`): stroke `--t-good` and its own width, so an end event keeps the heavy border the standard gives it.
- Nothing else changes look: lanes, the pool, data references and their associations, messages, labels and the logo.
- Only an element whose id is in `success.elements` is marked, and only where the picture was drawn from its file; a flow drawn from its Mermaid source shows no path and no switch.
- The switch shows only in the dialog, only for a flow whose `success.elements` is not empty. Its English label is `Success path`, its tip `Success path on or off · s`, `aria-pressed` its state; the key `s` does the same in the dialog.
- The state is kept under the local storage key `chat-success`, beside `chat-size`: `off` when off, absent when on, so on is the default. The column follows the same state.
- The reading line under a flow drawn with a path gains, in English, verbatim: `A green line runs the shortest way to an end where the flow does what it is for.`
- German is made after the owner has read the English (conventions/WRITING.md): the Translator writes it, the Editor reads it without the English, the Back-reader renders it, and the owner picks where they flag.
- The viewer's script and stylesheets are not modified, and the file the visitor saves is the file as it came.
- A hand stands only over a link: the switch is a button, as the zoom buttons are, and nothing of the path changes the cursor.
- Commits: `--author "Implementer <implementer@blust.ch>"` for code, `Translator <translator@blust.ch>` for German; trailers `Process: Delivery`, `Phase: Implement`, `Track: Code` (German: `Track: Prose`), then `Co-Authored-By`; messages in the git register, ending `Verified: …`.

## Review Focus

- A flow whose answer has `success` with no `elements`, or no `success` at all, or `elements` naming ids the drawing does not hold: nothing is marked, no switch shows, and nothing throws. Test in Task 2 and Task 3.
- A stored flow whose file a full session store gave up (`giveUpFile`): it is drawn from its source, so nothing is colored, and the kept copy carries no `success.elements`. Test in Task 2.
- A theme change while the dialog is open, and a redraw of the column: the path is marked again on the new drawing and shows the other theme's green. Test in Task 2.
- Local storage that refuses a write (private browsing): the switch still turns the path off and on for the page. Test in Task 3.
- An end event on the path keeps its heavy border width. Test in Task 2.

---

### Task 1: The fixtures are the releases' answers of today

**Files:**

- Modify: `test/fixtures/diagrams.json` (`steps-file`, `steps`), and `test/fixtures/flows/*.bpmn` only if the meta-model's kept files moved
- Modify: the fixture notes at the head of `test/chat-flow.test.mjs` (lines 9-16) and wherever else a note names the releases

**Interfaces:**

- Produces: `PICTURES["steps-file"].success` with `ways` (one, to Change handed to release) and `elements` (the file's ids on the path); `PICTURES.steps.success` with `ways` and no `elements`. Task 2 and Task 3 test against them.

- [ ] **Step 1: Capture** the `steps` answers for Build a change with its file and Credit a charge without, as the last refresh did (1244dc3): from `@companygraph/mcp-server@0.81.0` over the example it pins, meta-model 0.104.0, in the file's own form, the model left as the fixture had it; copy the kept files from meta-model's `v0.104.0` tag where they differ.
- [ ] **Step 2: Run** `npm test` — expected: PASS; the answers carry `success` and nothing pinned moved; update the notes' release numbers.
- [ ] **Step 3: Commit** — subject `The flow fixtures carry the success path`.

### Task 2: The path is drawn

**Files:**

- Modify: `assets/chat.js` (after `linkFlow` in `drawFlow`, line ~1455, and in `drawLarge`, line ~1645; `giveUpFile`, line 828; the words in `strings`, lines ~185 and ~249; the reading line in `labelFigure`, line ~1840)
- Modify: `assets/chat.css` (beside the flow rules, line ~258)
- Test: `test/chat-flow.test.mjs`

**Interfaces:**

- Consumes: the event's `success` (Task 1's fixtures).
- Produces: `markSuccess(viewer, d)` in `chat.js`, called after `linkFlow` wherever a flow is drawn from its file; the class `rbchat-success` on each marked `.djs-element`; the attribute `data-chat-success` on `document.documentElement`, `off` or absent, which Task 3 sets.

- [ ] **Step 1: Write the failing tests** in `test/chat-flow.test.mjs`, with its `asked`, `flown`, `expanded` and `DIALOG` helpers, in both themes:
  - `a flow's success path is green in the column and in the dialog`: after `flown`, every id in `PICTURES["steps-file"].success.elements` that the drawing holds carries `rbchat-success`, and no other `.djs-element` does; a marked sequence flow's `.djs-visual > path` has computed stroke the theme's `--t-good` as `rgb(…)` and width `3px`, and the fill of its `marker-end` the same green; a marked task's `rect` has stroke `--t-good` and width `2.5px`; the end event Change handed to release keeps its unmarked stroke width with the green color; the line from Review the change to Fix the findings keeps the viewer's gray; the same holds in the dialog after `expanded`.
  - `a flow without a path, or drawn from its source, shows none`: the answer with `success: { ways: [] , elements: [] }`, the answer with no `success`, the answer whose `elements` name only ids the file lacks, and `PICTURES.steps` (no file) — no element carries the class, no error reaches the page.
  - `a theme change draws the path again in the other green`: flip the page's theme with the dialog open and with it closed; the marked line's stroke follows.
  - `a file given up takes its path's ids with it`: the kept copy `giveUpFile` makes has no `success.elements` and keeps `success.ways`.
  - `the reading line says what the green is`: under a flow drawn with a path the reading line ends with the sentence in Global Constraints; under one without, it does not.
- [ ] **Step 2: Run** `node --test test/chat-flow.test.mjs` — expected: the new cases FAIL.
- [ ] **Step 3: Implement** `markSuccess(viewer, d)`: where `d.xml` is a string and `d.success.elements` an array, add `rbchat-success` to the graphics of each id the element registry holds, and for each marked connection whose visual names a `marker-end`, clone that marker once per drawing under an id of its own with the class `rbchat-success-marker` and point the line at it; call it after `linkFlow` in both draws. In `chat.css`, the rules of Global Constraints under `:root:not([data-chat-success="off"])`, each outweighing the viewer's inline style with `!important`, as the link color already does. `giveUpFile` copies `success` without `elements`. The English sentence goes in `strings("en").diagram` as `successReading`, added to the reading line where the flow was drawn with a path; German stays the English until Task 4.
- [ ] **Step 4: Run** `npm test` — expected: PASS; `sh conventions/conventions-check && sh conventions/conventions-format` — clean.
- [ ] **Step 5: Commit** — subject `A flow's success path is drawn green`.

### Task 3: The switch

**Files:**

- Modify: `assets/chat.js` (`expandFigure`, line ~1907, gives a flow with a path a control of its own where other pictures get the zoom bar; `largeKey`, line ~1683, takes `s`; a reader and a writer of `chat-success` beside `keepSize`, line ~795; the words)
- Modify: `assets/chat.css` (the switch takes the zoom buttons' look, with its pressed state)
- Test: `test/chat-flow.test.mjs`

**Interfaces:**

- Consumes: `data-chat-success` from Task 2.
- Produces: the button `.rbchat-success-switch` in the dialog's head.

- [ ] **Step 1: Write the failing tests**:
  - `the dialog's switch turns the success path off and on, and is kept`: after `expanded`, the head holds one `.rbchat-success-switch` with text `Success path`, `aria-pressed="true"` and tip `Success path on or off · s`; a click sets it `false`, the marked line's stroke goes back to the viewer's gray in the dialog and in the column, and `localStorage["chat-success"]` is `off`; a fresh page in the same context draws the flow with the path off and the switch unpressed; a second click turns it on and removes the key; the key `s` toggles it the same way.
  - `no switch for a flow without a path, or another picture`: a flow whose `success.elements` is empty, a flow drawn from its source and a process picture open with no switch.
  - `the switch works where storage refuses`: with `localStorage.setItem` throwing, a click still turns the path off for the page.
  - `the switch shows the hand and the path does not`: the switch's cursor is `pointer`; over a marked element that is no link the cursor is what it was.
- [ ] **Step 2: Run** `node --test test/chat-flow.test.mjs` — expected: the new cases FAIL.
- [ ] **Step 3: Implement**: read `chat-success` when the widget starts and set the root attribute; the switch built once like `zoomControls`, given to `M.open` as `controls` for a flow whose answer has a path; a click and the key `s` flip the attribute, `aria-pressed` and the stored key, the write in `try` as `keepSize` has it.
- [ ] **Step 4: Run** `npm test` and the conventions checks — expected: PASS, clean.
- [ ] **Step 5: Commit** — subject `A switch in the full-screen view turns the success path off and on`.
- [ ] **Step 6: Serve** a page on the machine's address in the local network that draws the fixture's flow in both themes, as the logo's page was served, and give the owner the address; the English words and the look wait for his word before Task 4.

### Task 4: German, and the map

**Files:**

- Modify: `assets/chat.js` (`strings("de").diagram`: the switch's label, its tip, the reading sentence)
- Modify: `docs/design-system/assets.md` (the chat's flow paragraph, line ~80), `README.md` (the widget's flow sentences)

- [ ] **Step 1: German** by the roles of conventions/: the Translator writes the three strings from the reviewed English with `GLOSSARY.md` and `GERMAN.md` open, the Editor reads them without the English, the Back-reader renders them; flags and term doubts go to the owner, and his picks are what ships. A glossary row owed to robertblust/conventions for success path is named in the PR, not written here.
- [ ] **Step 2: The map and the README** each gain the sentence that a flow drawn from its file shows its success path in the terminal's green, with a switch in the dialog kept in local storage.
- [ ] **Step 3: Run** `npm test` and the conventions checks — expected: PASS, clean.
- [ ] **Step 4: Commit** the German as Translator and the map as Implementer — subjects `The success path speaks German` and `The map says a flow shows its success path`.

After Task 4 the branch is pushed, a pull request opened and the work stops for the owner's merge word. The design release (a minor, its number the owner's) and the chat server's release follow together, then the sites and the hosts re-pin on his word.
