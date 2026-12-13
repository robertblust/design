// The vendored stage must be the repaired one.
//
// blust.ch and companygraph.io drifted by ten lines, and those ten lines are a bug fix that
// never travelled: `markH` — half a mark's HEIGHT, which is not half its width, because a
// folder's box is drawn 4px taller than a page's square. Vendor the wrong copy and this
// package would ship the bug to the repository that had already fixed it.
//
// So this is a guard, not a unit test: it asserts the identity of the bytes, not behavior.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

import { GROUPS, GROUP_NAMES } from "../lib/groups.mjs";

const PKG = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const asset = (rel) => fs.readFileSync(path.join(PKG, rel), "utf8");

test("stage.js carries markH — it is the repaired copy", () => {
  const js = asset("assets/stage.js");
  assert.match(js, /function markH\(/,
    "vendored stage.js has no markH: this is companygraph.io's buggy copy");
});

test("stage.js terminates spines at markH, never at a flat R_NODE", () => {
  const js = asset("assets/stage.js");
  const shape = js.slice(js.indexOf("function shape("));
  assert.ok(shape.includes("a.y + markH(a)"), "the spine's start still uses a flat half-width");
  assert.ok(!/a\.y \+ R_NODE/.test(shape), "a spine end still computes from R_NODE");
});

test("stage.js reads its data from a data-stage element, so it stays generic", () => {
  assert.match(asset("assets/stage.js"), /data-stage/);
});

test("a page that names no data throws, and the markup the message names carries crossorigin", () => {
  // Read rather than run: this package has no DOM harness and nothing here executes the
  // bootstrap, so its shape is what can be guarded and each site's suite proves the behavior.
  // Both halves matter to a site. A throw reaches page.on("pageerror") on every page, where a
  // console line reaches nothing — runSuite skips a check whose key is undefined, so a stage
  // page that never opted into `graph` would otherwise go green with a blank figure. And a
  // preload without `crossorigin` is not used: the file is requested twice.
  // The reader moved to card.js when a third page wanted it, so this reads card.js. The
  // invariant did not move: it is still the only thing standing between a page that forgot
  // its link and a green suite over a blank figure.
  const js = asset("assets/card.js");
  const boot = js.slice(js.indexOf('document.querySelector("link[data-stage]")'));
  assert.match(boot, /throw new Error\(who \+ ": this page names no data/,
    "a page naming no data is only logged about, so no suite reports it");
  assert.match(boot, /data-stage crossorigin>/,
    "the markup the message names preloads in a mode the fetch does not use");
});

test("the drawing runs outside the fetch's promise chain, so its own throws stay uncaught", () => {
  // The body used to run in a synchronous IIFE, and anything it threw was an uncaught exception
  // every site's suite reported. Handed to .then it would become an unhandled rejection instead,
  // which nothing in this family listens for — and a catch after it would blame the file for a
  // bug in the code. So the fetch's rejection gets its own handler and the drawing gets a task.
  // In card.js now, and generic: the caller is a callback rather than rbStage by name, which
  // is what let a second and a third page share it. What is guarded is unchanged — the
  // callback gets its own task and the rejection its own handler.
  const js = asset("assets/card.js");
  const boot = js.slice(js.indexOf('document.querySelector("link[data-stage]")'));
  assert.match(boot, /setTimeout\(function \(\) \{ cb\(parsed\); \}, 0\)/,
    "the caller is called from inside the promise chain");
  assert.ok(!/\.then\(cb\)/.test(boot), "the caller is still the chain's fulfillment handler");
  assert.ok(!/\.catch\(/.test(boot), "a trailing catch swallows whatever the caller throws");
  // And stage.js passes rbStage into it, so the drawing still runs on its own task.
  assert.match(asset("assets/stage.js"), /rbCard\.data\("stage\.js", rbStage\)/);
});

test("every asset is non-empty", () => {
  // "files" carries no asset on disk to check the size of — its entries are names
  // lib/assemble.mjs turns into bytes, not [from, to] pairs pointing at one. That the
  // assembled bytes are non-empty is asserted where they are produced, in assemble.test.mjs.
  for (const name of GROUP_NAMES.filter((n) => n !== "files"))
    for (const [from] of GROUPS[name]) {
      const size = fs.statSync(path.join(PKG, from)).size;
      assert.ok(size > 0, `${from} is empty`);
    }
});

test("the vendored d3 is the pinned 7.9.2 build", () => {
  assert.match(asset("assets/d3.v7.min.js"), /\/\/ https:\/\/d3js\.org v7\.9\.2/);
});

test("the prose list declares its own display and list-style", () => {
  // The pages that host the stage carry their own `.card ul` — a `list-style:none` grid. A
  // rule here that named only margin and padding inherited both, so the list drew no bullets
  // and took the page's row gap, and the CSS file looked correct while it did. Two
  // declarations, asserted because their absence is invisible outside a browser.
  const css = asset("assets/stage.css");
  const rule = css.slice(css.indexOf(".cbody ul.prose{"));
  const decls = rule.slice(0, rule.indexOf("}"));
  assert.match(decls, /display:\s*block/, ".cbody ul.prose leaves display to the host page");
  assert.match(decls, /list-style:\s*disc/, ".cbody ul.prose leaves list-style to the host page");
});

test("a `- ` block becomes a list, and the marker is not printed as text", () => {
  // card.js is browser code with no unit seam, so this is a shape guard like the ones above:
  // it asserts the branch builds a ul and strips the file's marker, not that it renders.
  const js = asset("assets/card.js");
  const branch = js.slice(js.indexOf('if (/^-\\s/.test(par))'));
  assert.ok(branch.includes('h("ul", null, "prose")'), 'a "- " block no longer builds a ul');
  assert.match(branch.slice(0, branch.indexOf("bodyEl.appendChild(ul)")), /replace\(\/\^-\\s\+\/, ""\)/,
    "the list marker is left in the item text");
});

test("inline bold becomes b, so a `**Name** — sentence` item does not print its asterisks", () => {
  // A shape guard, like the list guard above: card.js has no unit seam here and each site's
  // Playwright suite is what renders it. The surface schema writes every item of What it shows
  // as a bold name and a sentence, and the card printed the four asterisks around each name.
  const js = asset("assets/card.js");
  const fn = js.slice(js.indexOf("function inline(el, text"), js.indexOf("function para("));
  assert.match(fn, /\\\*\\\*/, "inline() never looks for a ** pair");
  assert.ok(fn.includes('h("b", '), "inline() builds no b element");
  assert.ok(fn.indexOf("`([^`]+)`") < fn.indexOf("\\*\\*"),
    "code is not split out before bold, so a ** inside backticks would turn bold");
});

test("card.js is in the stage group and defines rbCard with render, fmtPeriod and fmtDate", () => {
  const dests = GROUPS.stage.map(([, to]) => to);
  assert.ok(dests.includes("card.js"), "card.js is not shipped with the stage");
  const js = asset("assets/card.js");
  assert.match(js, /window\.rbCard\s*=\s*\{/);
  for (const fn of ["render", "fmtPeriod", "fmtDate"])
    assert.match(js, new RegExp(fn + ":\\s*" + fn), `rbCard exposes no ${fn}`);
});

test("stage.js no longer carries the card or the dates — it calls rbCard", () => {
  const js = asset("assets/stage.js");
  assert.ok(!/function fmtPeriod\(/.test(js), "fmtPeriod still lives in stage.js");
  assert.ok(!/function fmtDate\(/.test(js), "fmtDate still lives in stage.js");
  assert.ok(!/function extLink\(/.test(js), "extLink still lives in stage.js");
  assert.match(js, /rbCard\.render\(/);
  assert.match(js, /rbCard\.fmtPeriod\(/);
});

test("stage.css carries the ledger and the pressed expand control", () => {
  const css = asset("assets/stage.css");
  for (const sel of [".ledger{", ".ledger summary{", ".ledger .mark::after, .glyph::after{", ".ledger .body .card{", '.expand[aria-pressed="true"]{'])
    assert.ok(css.includes(sel), `stage.css lacks ${sel}`);
});

test("the card's eyebrow is the type alone, source is not drawn and skills are a grouped last section", () => {
  const js = asset("assets/card.js");
  assert.ok(!js.includes('e.type + " · " + e.id'), "the eyebrow still carries the path");
  assert.match(js, /h\("div", e\.type, "eyebrow"\)/);
  assert.match(js, /k !== "source" && k !== "skills"/, "source or skills is still drawn in the field list");
  assert.match(js, /h\("details", null, "grp"\)/, "skills are not grouped");
  assert.equal((js.match(/localeCompare\(y, "en"\)/g) || []).length, 2, "groups and chips are not both sorted");
  const css = asset("assets/stage.css");
  for (const sel of [".cbody .grp > summary{", ".cbody .grp > .chips{", ".cbody .chips a{", ".ledger .cbody h3{"])
    assert.ok(css.includes(sel), `stage.css lacks ${sel}`);
});

test("the card's prose is dim and its section headings are headings, not labels", () => {
  const css = asset("assets/stage.css");
  const decls = (sel) => { const r = css.slice(css.indexOf(sel)); return r.slice(0, r.indexOf("}")); };
  assert.match(decls(".cbody p{"), /color:var\(--dim\)/, "the card's paragraphs inherit ink");
  assert.match(decls(".cbody ul.prose{"), /color:var\(--dim\)/, "the card's lists inherit ink");
  assert.match(decls(".cbody ol.prose{"), /color:var\(--dim\)/, "the card's numbered lists inherit ink");
  assert.ok(css.includes(".cbody p code, .cbody ul.prose code, .cbody ol.prose code{color:var(--ink)}"), "inline code went dim with the prose");
  const h4 = decls(".cbody h4{");
  assert.doesNotMatch(h4, /text-transform/, ".cbody h4 is still an uppercase label");
  assert.match(h4, /Bricolage Grotesque/, ".cbody h4 is not in the title's face");
  assert.match(h4, /border-top:1px solid var\(--rule\)/, ".cbody h4 has no rule above it");
  assert.ok(css.includes(".ledger .cbody h4{"), "the ledger does not step the heading down");
  assert.match(decls(".cbody td{"), /color:var\(--dim\)/, "a table cell inherits ink");
  assert.ok(css.includes(".cbody td code{color:var(--ink)}"), "a quoted token in a cell went dim");
});

test("a classed link in the card or the chat has the family's one link style by hand: blue, a line only under the pointer", () => {
  const rest = (css, sel) => { const r = css.slice(css.indexOf(sel)); return r.slice(0, r.indexOf("}")); };
  const stage = asset("assets/stage.css"), chat = asset("assets/chat.css");
  for (const [css, sel] of [[stage, ".cbody a.go{"], [stage, ".cbody a.ext{"], [chat, ".rbchat-cites a.rbchat-cite{"]]) {
    const d = rest(css, sel);
    assert.match(d, /color:var\(--c-mid\)/, `${sel} is not the interactive blue`);
    assert.match(d, /border-bottom:1px solid transparent/, `${sel} draws a line at rest`);
    assert.doesNotMatch(d, /--c-weak/, `${sel} paints with the candidate's colour`);
  }
  assert.ok(stage.includes(".cbody a.go:focus-visible, .cbody a.ext:focus-visible{border-bottom-color:var(--c-mid)}"), "the card's links draw no line under the pointer");
  assert.match(chat, /\.rbchat-cites a\.rbchat-cite:focus-visible\{border-bottom-color:var\(--c-mid\)\}/, "the chat's links draw no line under the pointer");
  // An unclassed link is the page's link block's; a rule here would be a second link style.
  assert.doesNotMatch(chat, /\.rbchat-(body|notice) a[,{:]/, "the chat styles an unclassed link itself");
  assert.doesNotMatch(stage, /\.cfoot a\{[^}]*color|\.ledger \.none a\{/, "the stage styles an unclassed link itself");
});

test("a scrollbar in the chat or the card is the surface's own dim on no track, never the browser's pale bar", () => {
  const rest = (css, sel) => { const r = css.slice(css.indexOf(sel)); return r.slice(0, r.indexOf("}")); };
  // On the panel, not the log: the property inherits, so a table, a picture's box and the input follow.
  assert.match(rest(asset("assets/chat.css"), ".rbchat{"), /scrollbar-color:var\(--t-dim\) transparent/, "the chat's scrollbars are the browser's own");
  assert.match(rest(asset("assets/stage.css"), ".cbody{"), /scrollbar-color:var\(--dim\) transparent/, "the card's scrollbar is the browser's own");
});

test("the stage carries a history control that acts on the browser's history and nothing else", () => {
  const js = asset("assets/stage.js"), css = asset("assets/stage.css");
  assert.match(js, /hist\.className = "history"/, "stage.js does not build the control");
  assert.match(js, /stageHead\.insertBefore\(hist, expandBtn\)/, "the control is not placed between the path and Expand");
  for (const call of ["history.back()", "history.forward()", "history.go(delta)"]) assert.ok(js.includes(call), `stage.js lacks ${call}`);
  // On a page the control moves the browser and nothing else. Embedded in the chat's dialog it
  // may not: the tab's history is the visitor's, so there the trail is the history, and step()
  // is the one place that focuses a trail entry itself, behind the embed flag.
  const stepFn = js.slice(js.indexOf("function step(delta){"), js.indexOf("hFirst.addEventListener"));
  assert.match(stepFn, /^function step\(delta\)\{\n\s+if \(!EMBED\) \{ if \(delta === -1\) history\.back\(\); else if \(delta === 1\) history\.forward\(\); else history\.go\(delta\); return; \}/, "on a page the control does not move the browser first");
  assert.ok(!/\bfocus\(trailNode|focus\(nodeById\(trail/.test(js.replace(stepFn, "")), "the control focuses a node itself outside the embedded stage");
  for (const k of ["hFirst", "hBack", "hNext"]) assert.ok(!new RegExp(k + "\\.addEventListener\\([^\\n]*history\\.").test(js), k + " moves the history directly rather than through step()");
  assert.match(js, /aria-disabled/, "a side with nowhere to go is disabled for real, which drops the focus");
  assert.ok(!/hFirst\.disabled|hBack\.disabled|hNext\.disabled/.test(js), "a button uses the disabled attribute");
  assert.match(js, /ev\.key === "ArrowLeft"/, "Left is not bound"); assert.match(js, /ev\.key === "ArrowRight"/, "Right is not bound");
  assert.match(js, /ev\.altKey \|\| ev\.ctrlKey \|\| ev\.metaKey/, "the keys do not yield to a modifier");
  for (const sel of [".stagehead{display:grid; grid-template-columns:1fr auto 1fr", ".history .slab{", ".history .lcd{", ".history .step{", '.history button[aria-disabled="true"]{'])
    assert.ok(css.includes(sel), `stage.css lacks ${sel}`);
});

test("a chip carries the claimed level as marks, and a hover is a note on the thing", () => {
  const js = asset("assets/card.js"), css = asset("assets/stage.css"), stage = asset("assets/stage.js");
  assert.match(js, /function withLevel\(/, "card.js does not decorate a chip with its level");
  assert.match(js, /marks\.setAttribute\("aria-hidden", "true"\)/, "the marks are read out square by square");
  assert.match(js, /a\.setAttribute\("aria-label", name \+ ", " \+ claimed\)/, "the label does not name the level");
  assert.match(js, /tab\.columns\.indexOf\("Level"\)/, "the level is not read off the owner's Level column");
  assert.match(js, /function describe\(el, kind, name, text\)/, "card.js has no tooltip");
  assert.match(js, /el\.removeAttribute\("title"\)/, "a described element keeps a browser title beside the tooltip");
  assert.match(js, /setAttribute\("role", "tooltip"\)/, "the tooltip has no role");
  assert.match(js, /setAttribute\("aria-describedby", "tip"\)/, "the target does not point at the tooltip");
  assert.match(js, /closest\("dialog\[open\]"\)\) \|\| document\.body/, "the tooltip stays under an open dialog's top layer");
  assert.match(js, /describe: describe/, "describe is not exported for the stage");
  assert.ok(!/\.title = /.test(stage), "stage.js still sets a browser title");
  assert.match(stage, /rbCard\.describe\(/, "the transport does not use the tooltip");
  assert.match(js, /if \(held === el\) \{ fillTip\(el\);/, "a tooltip showing for its element keeps the text it had before the element changed");
  assert.match(js, /undescribe: undescribe/, "undescribe is not exported for the stage");
  assert.match(stage, /rbCard\.undescribe\(el\)/, "a transport button with nowhere to go keeps showing the tooltip it had");
  for (const sel of [".cbody .chips .lv{", ".cbody .chips .lv i.on{", ".tip{position:fixed", "background:var(--raise); border:1px solid var(--rule)", ".tip .k{display:none}", ".tip .n{color:var(--ink)"])
    assert.ok(css.includes(sel), `stage.css lacks ${sel}`);
});

test("stage.css carries the kind filter beside Open all", () => {
  const css = asset("assets/stage.css");
  for (const sel of [".stagehead .right{", ".kinds > summary{", ".kinds .menu{", ".kinds .menu input:checked{", ".kinds .menu .all{", ".ledger .none{"])
    assert.ok(css.includes(sel), `stage.css lacks ${sel}`);
  assert.match(css, /\.expand\{[^}]*line-height:1\.5/, "Open all and the filter do not share a line box");
  assert.match(css, /\.stagehead \.right\{grid-column:3;/, "the right-hand group does not name its column, and a page with no transport centers it");
});

test("the ledger's mark is the kind, and the caption carries the same marks", () => {
  const css = asset("assets/stage.css");
  const decls = (sel) => { const r = css.slice(css.indexOf(sel)); return r.slice(0, r.indexOf("}")); };
  for (const sel of [".ledger li.under::before{"])
    assert.ok(css.includes(sel), `stage.css lacks ${sel}`);
  // Every shape is drawn once, for the row's mark and for the caption's glyph in the same
  // rule. A shape changed on one and left on the other is a caption that explains a mark the
  // ledger no longer draws, which is the drift the pairing exists to prevent.
  for (const kind of ["independent", "project", "community", "education"])
    assert.ok(css.includes(`.ledger .k-${kind} .mark::after, .glyph.k-${kind}::after{`),
      `the ${kind} mark and its glyph are not one rule`);
  assert.ok(css.includes(".ledger .k-role .mark::after, .ledger .k-independent .mark::after, .glyph.k-role::after, .glyph.k-independent::after{"),
    "the track's mark and its glyph are not one rule");
  assert.ok(css.includes(".ledger .mark::after, .glyph::after{"), "the plain square and its glyph are not one rule");
  assert.match(decls(".ledger .mark, .glyph{"), /width:1\.25rem; height:1rem/, "the glyph is not the mark's box");
  assert.match(decls("\n  .glyph{"), /display:inline-block; vertical-align:middle/, "the glyph does not sit in a line of prose");
  assert.match(decls(".ledger .k-independent .mark::after, .glyph.k-independent::after{"), /border:2\.5px solid var\(--c-firm\)/, "an independent period is not a hollow square in the track's color");
  assert.match(decls(".ledger .k-project .mark::after, .glyph.k-project::after{"), /rotate\(45deg\)/, "a project is not a diamond");
  assert.match(decls(".ledger .k-community .mark::after, .glyph.k-community::after{"), /border-radius:50%/, "community work is not a circle");
  assert.match(decls(".ledger .k-education .mark::after, .glyph.k-education::after{"), /clip-path:polygon/, "education is not a triangle");
  assert.match(decls(".ledger details[open] > summary .mark::before{"), /border:2px solid var\(--ink\)/, "the open ring is not on the box");
  assert.match(decls(".ledger .k-role .name, .ledger .k-independent .name{"), /font-size:1\.3rem/, "the track's title did not step up");
  assert.match(decls(".ledger .what{"), /2\.2rem/, "the indent did not widen");
});

test("the ledger's gutter shows the range wide and the start year narrow", () => {
  const css = asset("assets/stage.css");
  assert.ok(css.includes(".ledger .when .start{display:none}"), "the start year is not hidden wide");
  const narrow = css.slice(css.indexOf("@media (max-width:640px){\n    .ledger{--when:4.2rem}"));
  assert.ok(narrow.includes(".ledger .when .range{display:none}"), "the range is not hidden narrow");
  assert.ok(narrow.includes(".ledger .when .start{display:inline}"), "the start year is not shown narrow");
});

test("stage.js opens the expanded stage when the address asks for it, and cleans the address", () => {
  const js = asset("assets/stage.js");
  assert.match(js, /function expand\(\)/);
  assert.match(js, /expandBtn\.addEventListener\("click", expand\)/);
  assert.match(js, /stage=expanded/);
  const branch = js.slice(js.indexOf("stage=expanded"));
  assert.ok(branch.includes("history.replaceState"), "the parameter is not taken out of the address");
  assert.ok(branch.includes("expand();"), "the parameter does not open the stage");
  assert.ok(branch.includes("modal.focus("), "the dialog does not take the focus on arrival");
  assert.ok(asset("assets/stage.css").includes("dialog.modal:focus, dialog.modal:focus-visible{outline:none}"), "the dialog would draw a ring");
});

test("card.js abbreviates the German months the way WRITING.md does", () => {
  // Jan., Febr., März, Apr., Mai, Juni, Juli, Aug., Sept., Okt., Nov., Dez. — the period
  // where German abbreviates and none where it does not. The English list stays three
  // letters without a period, which is that language's rule.
  const js = asset("assets/card.js");
  const m = /de:\s*\[([^\]]+)\]/.exec(js);
  assert.ok(m, "card.js has no German month list");
  const de = m[1].split(",").map(s => s.trim().replace(/"/g, ""));
  assert.deepEqual(de, ["Jan.", "Febr.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."]);
  const e = /en:\s*\[([^\]]+)\]/.exec(js);
  assert.deepEqual(e[1].split(",").map(s => s.trim().replace(/"/g, "")), ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
});

// A source guard, not a unit test: this package has no DOM and nothing here executes the
// bootstrap. The behavior is proved by each site's Playwright suite, which loads the page.
test("card.js owns the data reader, and names the caller in what it throws", () => {
  const js = asset("assets/card.js");
  assert.match(js, /rbCard = \{[^}]*data: data/, "rbCard does not export data");
  assert.match(js, /function data\(who, cb\)/, "card.js has no data(who, cb)");
  assert.match(js, /querySelector\("link\[data-stage\]"\)/, "data() does not find the link");
  assert.match(js, /who \+ ": this page names no data/,
    "the throw does not name the caller, so the message cannot say which script wanted it");
  assert.match(js, /crossorigin/, "the message does not spell the markup it wants");
});

test("stage.js calls the shared reader rather than carrying its own", () => {
  const js = asset("assets/stage.js");
  assert.match(js, /rbCard\.data\("stage\.js"/, "stage.js does not call the shared reader");
  assert.ok(!/querySelector\("link\[data-stage\]"\)/.test(js),
    "stage.js still finds the link itself — that is the second copy this release removed");
});

test("stage.js places an entity once, however many edges reach it", () => {
  const js = asset("assets/stage.js");
  assert.match(js, /var p = placed\[id\];/, "the neighbourhood no longer looks up what it has already placed");
  assert.match(js, /else if \(p\.more\) p\.more\.push\(r\);/, "a further edge to a placed node no longer joins it");
});

test("card.js links a single-valued field through the edge the parser drew for it", () => {
  const js = asset("assets/card.js");
  assert.match(js, /x\.from === e\.id && x\.via === k/, "the card no longer looks for a field's own edge");
  assert.match(js, /dd\.appendChild\(refId\(edge\.to\)\)/, "a single-valued reference is no longer linked where its edge lands");
});


test("Expand and the expanded stage's cross carry the family's note, in both languages", () => {
  const src = asset("assets/stage.js");
  assert.match(src, /expand:\{ en:"Open full screen",\s+de:"Im Vollbild öffnen" \}/, "Expand's note is gone or untranslated");
  assert.match(src, /shrink:\{ en:"Close full screen", de:"Vollbild schliessen" \}/, "the cross's note is gone or untranslated");
  assert.match(src, /rbCard\.describe\(expandBtn, "", t\("expand"\), ""\);/, "Expand is not described");
  assert.match(src, /rbCard\.describe\(closeBtn, "", t\("shrink"\), "Esc"\);/, "the cross is not described, or no longer names its key");
  assert.match(src, /new MutationObserver\(noteControls\)/, "the notes do not follow a language switch");
});

test("focus shows a note only where the browser draws a focus ring", () => {
  const src = asset("assets/card.js");
  assert.match(src, /function keyed\(el\)\{ try \{ return el\.matches\(":focus-visible"\); \}/, "focus is no longer asked whether it came from a keyboard");
  assert.match(src, /if \(el && keyed\(el\)\) showTip\(el\);/, "a script's focus, such as a dialog opening, shows a note under the pointer");
});

// The vendored Mermaid is the release's own file, byte for byte: its license and NOTICE speak for
// that file, and a copy edited here would be a fork nobody reviews.
test("mermaid.min.js is Mermaid 12.0.0's dist file, unmodified, and its license is the upstream text", () => {
  const sha = (rel) => crypto.createHash("sha256").update(fs.readFileSync(path.join(PKG, rel))).digest("hex");
  assert.equal(sha("assets/mermaid.min.js"), "28fca7ae6ebc7ed7bb63bde63136a74bfef14f296a57e403657eeb8b32836073");
  assert.equal(sha("assets/mermaid.LICENSE.txt"), "ec9fb67dcb25eccc416ed56e1aab819222c805a2a4bfe4cb19e7556bf2ffde80");
  assert.match(asset("assets/mermaid.min.js"), /globalThis\["mermaid"\]/);
});

// The flow viewer is the library's release as npm carries it, its navigated viewer's bundle and
// its two stylesheets, byte for byte under names of our own: its license asks that the logo it
// draws is neither removed nor changed, and a file edited here could no longer show it does not.
test("the flow viewer's three files are the library's 18.33.1 dist files, unmodified, and its license is the upstream text", () => {
  const sha = (rel) => crypto.createHash("sha256").update(fs.readFileSync(path.join(PKG, rel))).digest("hex");
  assert.equal(sha("assets/flow-viewer.min.js"), "906638724912858a3cca33ba81c6243dece74d7be136dad5685e626ada618d75");
  assert.equal(sha("assets/flow-viewer-diagram.css"), "73f990dcd6cd2ed696aa63a3c73822a97f0ea69a221d76ebe6cf24b01111df21");
  assert.equal(sha("assets/flow-viewer.css"), "a1add5dca479c779a54adda507f26796f4d61a5ae15f6cc14a1b017ff65b4015");
  assert.equal(sha("assets/flow-viewer.LICENSE.txt"), "5788cf8bd61481776cee1c943595525499a1355c045e9244f92e6c8092c06770");
  // The global the bundle sets is the library's own name, not one of ours.
  assert.match(asset("assets/flow-viewer.min.js"), /\.BpmnJS=t\(\)/);
});
