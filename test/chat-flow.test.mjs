// The viewer the chat group ships for a flow's file, in Chromium, under the content policy the
// sites serve. Before the widget leans on it, this is the check that the vendored library, as
// it ships, opens a file on such a page: nothing it does is refused by the policy and nothing
// it asks for leaves the page's origin. The page is the smallest that carries it, the two
// stylesheets linked and the script loaded from beside the page, as a site serves them. The
// page's own box is sized from a stylesheet beside it, not a style attribute, so a refusal the
// policy reports here is the viewer's and never the page's.
//
// test/fixtures/flows/ holds two of the kept files of the meta-model's example at its release
// v0.104.0, copied byte for byte from its verify/fixtures/flows/.
//
// Then the widget drawing with it: a page carrying chat.js, served with a chat endpoint that
// answers from a script, as test/chat-diagram.test.mjs serves it. Its pictures are the MCP
// server's own answers at its release v0.81.0, the `steps` shape over the meta-model's example
// at v0.104.0, which that release pins: `steps-file` is Build a change asked for with its file,
// and `steps` is Credit a charge asked for without one. They stand in test/fixtures/diagrams.json
// in the file's own form, the answer as the server gives it but for the model it names.
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { withPolicy } from "../lib/csp.mjs";
import { watchPolicy } from "./fixtures/policy.mjs";
import { TERMINAL } from "./fixtures/terminal.mjs";

const PKG = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const asset = (f) => fs.readFileSync(path.join(PKG, "assets", f));
const FLOW = fs.readFileSync(path.join(PKG, "test", "fixtures", "flows", "build-a-change.bpmn"), "utf8");
const PICTURES = JSON.parse(fs.readFileSync(path.join(PKG, "test", "fixtures", "diagrams.json"), "utf8"));
// The light theme's ground, which the plate behind the logo is painted in: read from the tokens
// block's rule for the light theme, found by its selector, so no order of the rules can pass
// another theme's ground off as the light one.
const LIGHT_GROUND = fs.readFileSync(path.join(PKG, "blocks", "tokens.css"), "utf8").match(/:root\[data-theme="light"\]\s*\{[^}]*?--ground:\s*(#[0-9A-Fa-f]{6})/)[1];
// The kept file of Credit a charge, and two files the viewer opens with no warning and draws
// nothing of: that file with its drawing emptied, and one whose process and drawing are both empty.
const CREDIT = fs.readFileSync(path.join(PKG, "test", "fixtures", "flows", "credit-a-charge.bpmn"), "utf8");
const drawingEmptied = (xml) => xml.replace(/(<([\w:]+Plane)\b[^>]*>)[\s\S]*?(<\/\2>)/, "$1$3");
const EMPTIED = drawingEmptied(CREDIT);
// Build a change with its first step's shape and every line drawn to it left out of the drawing,
// which the viewer opens with no warning and draws without that step. A shape or a line names
// its element in the attribute ending in `Element`, and its tag ends in `Shape` or `Edge`.
const FIRST_STEP = PICTURES["steps-file"].xml.match(/Element="(Step_[^"]+)"/)[1];
const UNSHAPED = PICTURES["steps-file"].xml.replace(new RegExp(`<([\\w:]+(?:Shape|Edge)) id="[^"]*" \\w+Element="[^"]*${FIRST_STEP}[^"]*"[\\s\\S]*?</\\1>\\s*`, "g"), "");
const EMPTY_PROCESS = drawingEmptied(CREDIT.replace(/<collaboration\b[\s\S]*?<\/collaboration>\s*/, "").replace(/(<process\b[^>]*>)[\s\S]*?(<\/process>)/, "$1$2"))
  .replace(/(<[\w:]+Plane\b[^>]*?\w+Element=)"[^"]*"/, `$1"${CREDIT.match(/<process id="([^"]+)"/)[1]}"`);

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<link rel="stylesheet" href="flow-viewer-diagram.css"><link rel="stylesheet" href="flow-viewer.css">
<link rel="stylesheet" href="page.css">
</head><body><div class="flow"></div>
<script src="flow-viewer.min.js"></script></body></html>`;
// The sites' policy with inline styles refused as well, for the case that shows the viewer
// needs none: the replace is checked, so a policy that changed its wording fails here rather
// than serving the sites' own policy under this case's name.
const LOOSE = "style-src 'self' 'unsafe-inline'";
const STRICT = withPolicy(PAGE).replace(LOOSE, "style-src 'self'");
assert.ok(withPolicy(PAGE).includes(LOOSE) && !STRICT.includes("'unsafe-inline'"), "the strict page refuses inline styles");

// A page with the chat, as test/chat-diagram.test.mjs has it: the page family's tokens, the
// terminal's, and the widget's stylesheet beside them.
const WIDGET = `<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
:root{--ground:#0C0E13;--raise:#171A21;--rule:#232833;--ink:#EFEDE8;--dim:#8A8B86;--c-mid:#7FA3D8;--press:#1b2231;--deck-drop:rgba(0,0,0,.4)}
:root[data-theme="light"]{--ground:#FAF9F5;--raise:#F2F0EA;--rule:#DFDCD3;--ink:#16181D;--dim:#5F6058;--c-mid:#3A6DA6;--press:#E7ECF4}
body{background:var(--ground);color:var(--ink)}
</style><style>${TERMINAL}</style><link rel="stylesheet" href="/chat.css"></head><body><p>A page.</p>
<script src="/chat.js" data-chat="/chat" data-model="/model/" defer></script></body></html>`;

// What the next POST answers, and whether the viewer's script is served at all.
// `hold` keeps the viewer's script back until the promise it names settles, so a test can press
// Expand before the viewer has arrived.
// `queue` answers each POST in turn, for a conversation of several questions.
const state = { events: [], viewer: true, hold: null, queue: null };
const sse = (events) => events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join("");
let server, base, browser;
// What the page's content policy refused; the page runs under the one `design sync` writes.
let refused;
afterEach(() => { assert.deepEqual(refused.splice(0), []); });

before(async () => {
  server = http.createServer((req, res) => {
    const url = req.url.split("?")[0];
    if (req.method === "POST" && url === "/chat") { res.writeHead(200, { "content-type": "text/event-stream" }); res.end(sse(state.queue && state.queue.length ? state.queue.shift() : state.events)); return; }
    const files = {
      "/": ["text/html", withPolicy(PAGE)],
      "/strict": ["text/html", STRICT],
      "/widget": ["text/html", withPolicy(WIDGET)],
      "/page.css": ["text/css", ".flow{width:900px;height:600px}"],
      "/flow-viewer.min.js": ["text/javascript", asset("flow-viewer.min.js")],
      "/flow-viewer.css": ["text/css", asset("flow-viewer.css")],
      "/flow-viewer-diagram.css": ["text/css", asset("flow-viewer-diagram.css")],
      "/chat.js": ["text/javascript", asset("chat.js")],
      "/chat.css": ["text/css", asset("chat.css")],
      "/modal.js": ["text/javascript", asset("modal.js")],
      "/modal.css": ["text/css", asset("modal.css")],
      "/mermaid.min.js": ["text/javascript", asset("mermaid.min.js")],
    };
    if (!state.viewer) delete files["/flow-viewer.min.js"];
    const hit = files[url];
    const answer = () => {
      if (!hit) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "content-type": hit[0] }); res.end(hit[1]);
    };
    if (url === "/flow-viewer.min.js" && state.hold) state.hold.then(answer); else answer();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
  refused = watchPolicy(browser);
});
after(async () => { await browser.close(); await new Promise((r) => server.close(r)); });

// One page opened, the fixture imported, and what came of it: the warnings, the text the picture
// draws, every request the page made and the logo links in the box.
async function opened(at) {
  const page = await browser.newPage();
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto(base + at);
  const result = await page.evaluate(async (xml) => {
    // `BpmnJS` is the library's own global, the name its bundle sets on window; none of ours.
    const viewer = new window.BpmnJS({ container: document.querySelector(".flow") });
    const { warnings } = await viewer.importXML(xml);
    return { warnings: warnings.map((w) => w.message), drawn: document.querySelector(".flow svg")?.textContent ?? "" };
  }, FLOW);
  await page.waitForLoadState("networkidle");
  const logos = await page.$$eval(".flow a.bjs-powered-by", (els) => els.length);
  await page.close();
  return { ...result, requests, logos };
}

for (const [name, at] of [["the viewer opens a flow's file under the page's policy", "/"], ["the viewer opens a flow's file with inline styles refused too", "/strict"]]) {
  test(name, async () => {
    const { warnings, drawn, requests, logos } = await opened(at);
    assert.deepEqual(warnings, []);
    assert.match(drawn, /Build a change/, "the flow's own name is drawn");
    assert.ok(requests.every((u) => u.startsWith(base)), `only the page's own origin: ${requests.filter((u) => !u.startsWith(base))}`);
    assert.equal(logos, 1, "the library's logo link is in the picture");
  });
}

// ─── The widget draws with it ──────────────────────────────────────────────────────────────

// A fresh tab on the chat's page, in the theme given, the panel opened, one question asked and
// its answer finished.
// `scale` sets the log in a scale transform before the answer arrives, as a deck sets a slide
// that is not drawn at its own size: the PDF export shoots a 1600-wide slide at 1280.
async function asked(events, { viewer = true, viewport, theme = "dark", hold = null, touch = false, scale = null } = {}) {
  state.events = [...events, ["done", { model: null, spent: 1, dayLeft: 1 }]];
  state.viewer = viewer;
  state.hold = hold;
  state.queue = null;
  const page = await browser.newPage({ ...(viewport ? { viewport } : {}), ...(touch ? { hasTouch: true } : {}) });
  const requests = [], errors = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "/widget");
  await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
  if (scale) await page.addStyleTag({ content: `.rbchat-log{transform:scale(${scale});transform-origin:0 0}` });
  await page.click(".rbchat-open");
  await page.fill(".rbchat-form textarea", "show me");
  await page.press(".rbchat-form textarea", "Enter");
  await page.waitForSelector(".rbchat-assistant[aria-live]");
  return { page, requests, errors };
}
// A flow drawn and fitted: the viewer's own logo is in the figure's box, and the box has its height.
const FLOWN = ".rbchat-diagram-box .rbchat-flow:not(.rbchat-flow-next) a.bjs-powered-by";
async function flown(page) {
  await page.waitForSelector(FLOWN);
  await page.waitForFunction(() => { const f = document.querySelector(".rbchat-diagram-box .rbchat-flow:not(.rbchat-flow-next)"); return f && f.style.height !== ""; });
}
// What a Mermaid picture is, as test/chat-diagram.test.mjs expects it: its svg in the box, each
// node a link to where it lives, and no sentence of failure and no source shown in its place.
async function drawnFromSource(page, d, requests) {
  await page.waitForSelector(".rbchat-diagram-box svg a");
  for (const n of d.nodes) {
    const href = await page.$eval(`.rbchat-diagram svg a[aria-label="${n.title}"]`, (a) => a.getAttribute("href"));
    assert.equal(href, `/model/?stage=expanded#${n.id}`, n.title);
  }
  assert.equal(await page.$$eval(".rbchat-diagram-failed, .rbchat-diagram pre", (els) => els.length), 0, "no message and no source");
  assert.equal(await page.$$eval(".rbchat-diagram-box :is(.rbchat-flow, .rbchat-flow-plate, .djs-container)", (els) => els.length), 0, "nothing of the viewer is left in the box");
  assert.equal(requests.filter((u) => u.endsWith("/mermaid.min.js")).length, 1);
}

test("a picture with a file is drawn by the viewer", async () => {
  const d = PICTURES["steps-file"];
  const { page, requests } = await asked([["diagram", d], ["text", { text: "Build a change runs in three lanes." }]]);
  await flown(page);
  const steps = d.elements.filter((e) => e.element.startsWith("Step_")).map((e) => e.element);
  assert.ok(steps.length > 0, "the fixture holds steps");
  for (const step of steps) assert.equal(await page.$$eval(`.rbchat-diagram-box .djs-container .djs-shape[data-element-id="${step}"]`, (els) => els.length), 1, step);
  assert.equal(await page.$$eval(".rbchat-diagram-box svg[aria-roledescription]", (els) => els.length), 0, "no Mermaid svg");
  assert.equal(requests.filter((u) => u.endsWith("/mermaid.min.js")).length, 0, "Mermaid is not fetched for a flow");
  assert.equal(requests.filter((u) => u.endsWith("/flow-viewer.min.js")).length, 1);
  assert.equal(await page.$$eval(".rbchat-diagram-failed, .rbchat-diagram pre", (els) => els.length), 0);
  assert.ok(requests.every((u) => u.startsWith(base)), `only the page's own origin: ${requests.filter((u) => !u.startsWith(base))}`);
  await page.close();
});

test("a picture without a file, a file the viewer refuses and a viewer that does not load are drawn from their Mermaid source", async () => {
  for (const [name, xml] of [["the drawing emptied", EMPTIED], ["an empty process", EMPTY_PROCESS]]) {
    assert.ok(xml !== CREDIT && !/<[\w:]+Plane\b[^>]*>\s*<[^/]/.test(xml), `${name}: the drawing holds nothing`);
  }
  assert.ok(!UNSHAPED.includes(`Element="${FIRST_STEP}"`) && UNSHAPED.includes(`id="${FIRST_STEP}"`), "the step stands in the file and has no shape");
  const cases = [
    ["without a file", PICTURES.steps, {}],
    ["a file the viewer refuses", { ...PICTURES["steps-file"], xml: "this is not a file" }, {}],
    ["a viewer that does not load", PICTURES["steps-file"], { viewer: false }],
    // A file the viewer opens without a warning and draws nothing of is no picture either.
    ["a file whose drawing is emptied", { ...PICTURES.steps, xml: EMPTIED }, {}],
    ["a file with an empty process", { ...PICTURES.steps, xml: EMPTY_PROCESS }, {}],
    ["a file that gives a step no shape", { ...PICTURES["steps-file"], xml: UNSHAPED }, {}],
  ];
  for (const [name, d, options] of cases) {
    const { page, requests } = await asked([["diagram", d], ["text", { text: "A flow." }]], options);
    await drawnFromSource(page, d, requests).catch((e) => { throw new Error(`${name}: ${e.message}`, { cause: e }); });
    await page.close();
  }
});

test("a file whose warning names an element the viewer did not draw is drawn from its Mermaid source", async () => {
  // The viewer warns in two forms: reading the file, of a shape that names a step the file does
  // not hold; drawing it, of a line whose step has no shape and so was never drawn.
  const d = PICTURES["steps-file"];
  // A shape names the element it draws in its attribute ending in `Element`, and its tag ends in `Shape`.
  const step = d.xml.match(/Element="(Step_[^"]+)"/)[1];
  const cases = [
    ["a shape naming no step", d.xml.replace(new RegExp(`(\\w+Element=)"${step}"`), '$1"Step_none"')],
    ["a step with no shape", d.xml.replace(new RegExp(`<([\\w:]+Shape) id="${step}_di"[\\s\\S]*?</\\1>\\s*`), "")],
  ];
  for (const [name, xml] of cases) {
    assert.notEqual(xml, d.xml, name);
    const { page, requests } = await asked([["diagram", { ...d, xml }], ["text", { text: "A flow." }]]);
    await drawnFromSource(page, d, requests).catch((e) => { throw new Error(`${name}: ${e.message}`, { cause: e }); });
    await page.close();
  }
});

// Where the drawing lies against its box: the canvas, the drawn layer and the box, in the page's pixels.
const placed = (page) => page.$eval(".rbchat-diagram-box", (box) => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
  return { box: r(box), canvas: r(box.querySelector(".djs-container svg")), drawn: r(box.querySelector(".djs-container svg .viewport")), scroll: box.scrollWidth - box.clientWidth };
});
function assertFitted(at, where) {
  const s = JSON.stringify(at);
  assert.ok(at.canvas.width <= at.box.width + 0.5, `${where}: the canvas is no wider than the box ${s}`);
  assert.ok(at.drawn.left >= at.box.left - 0.5 && at.drawn.right <= at.box.right + 0.5, `${where}: the drawing lies inside the box ${s}`);
  assert.ok(at.drawn.top >= at.box.top - 0.5 && at.drawn.bottom <= at.box.bottom + 0.5, `${where}: the drawing's height is the box's ${s}`);
  assert.ok(at.drawn.width >= at.box.width * 0.9, `${where}: fitted to the width, not only cut to it ${s}`);
  assert.equal(at.scroll, 0, `${where}: nothing to scroll sideways`);
}

test("a flow is fitted to the column", async () => {
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  const wide = await placed(page);
  assertFitted(wide, "a desktop's column");
  // A phone's column is the screen's width, narrower than the desktop's panel: the picture follows it.
  await page.setViewportSize({ width: 380, height: 800 });
  await page.waitForFunction((w) => Math.abs(document.querySelector(".rbchat-diagram-box .djs-container svg .viewport").getBoundingClientRect().width - w) > 20, wide.drawn.width);
  const narrow = await placed(page);
  assert.ok(narrow.box.width < wide.box.width - 50, JSON.stringify({ wide: wide.box, narrow: narrow.box }));
  assertFitted(narrow, "a phone's column");
  await page.close();
});

// A shape's stroke, and the token the line is drawn in where the box stands, each as the browser computes a color.
const strokeAndToken = (page, step) => page.$eval(".rbchat-diagram-box", (box, step) => {
  const probe = document.createElement("span");
  probe.style.color = getComputedStyle(box).getPropertyValue("--dim").trim();
  box.appendChild(probe);
  const token = getComputedStyle(probe).color;
  probe.remove();
  const shape = box.querySelector(`.rbchat-flow:not(.rbchat-flow-next) .djs-shape[data-element-id="${step}"] .djs-visual > rect`);
  return { stroke: getComputedStyle(shape).stroke, token, shapes: box.querySelectorAll(".rbchat-flow:not(.rbchat-flow-next) .djs-shape").length };
}, step);

test("a theme switch recolors a flow", async () => {
  const d = PICTURES["steps-file"];
  // A task off the success path, which keeps the viewer's line.
  const step = d.elements.find((e) => e.element.startsWith("Step_") && d.xml.includes(`<task id="${e.element}"`) && !d.success.elements.includes(e.element)).element;
  const { page } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { theme: "light", viewport: { width: 1280, height: 900 } });
  await flown(page);
  const light = await strokeAndToken(page, step);
  assert.equal(light.stroke, light.token, "the light theme's line");
  const before = await page.$eval(".rbchat-diagram", (f) => f.previousElementSibling && f.previousElementSibling.outerHTML);
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.waitForFunction(([step, was]) => {
    const r = document.querySelector(`.rbchat-diagram-box .rbchat-flow:not(.rbchat-flow-next) .djs-shape[data-element-id="${step}"] .djs-visual > rect`);
    return r && getComputedStyle(r).stroke !== was;
  }, [step, light.stroke]);
  await flown(page);
  const dark = await strokeAndToken(page, step);
  assert.equal(dark.stroke, dark.token, "the dark theme's line");
  assert.notEqual(dark.token, light.token);
  assert.equal(dark.shapes, light.shapes, "the same shapes");
  assert.equal(await page.$$eval(".rbchat-diagram-box .rbchat-flow", (els) => els.length), 1, "one drawing, the old one gone");
  assert.equal(await page.$eval(".rbchat-diagram", (f) => f.previousElementSibling && f.previousElementSibling.outerHTML), before, "its place in the answer");
  assertFitted(await placed(page), "after the switch");
  await page.close();
});

// The logo as the library draws it on a bare page, with nothing of ours on it.
async function bareLogo() {
  const page = await browser.newPage();
  await page.goto(base + "/");
  const logo = await page.evaluate(async (xml) => {
    // The library's own global again, as in opened() above.
    const viewer = new window.BpmnJS({ container: document.querySelector(".flow") });
    await viewer.importXML(xml);
    const a = document.querySelector(".flow a.bjs-powered-by");
    return { html: a.outerHTML, href: a.getAttribute("href") };
  }, FLOW);
  await page.close();
  return logo;
}
// The logo where the widget drew the picture: what it is, where it lies, what lies over it and
// what is behind it at its center and its four corners, and its contrast against that. `root` is
// what holds the picture: the figure in the column, or the dialog's body.
const logoAt = (page, root = ".rbchat-diagram") => page.$eval(root, (fig) => {
  const logo = fig.querySelector(".rbchat-flow:not(.rbchat-flow-next) a.bjs-powered-by");
  // A point is hit only where it is on screen, so the logo is scrolled into the log's view first.
  logo.scrollIntoView({ block: "center" });
  const rgb = (c) => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : null; };
  const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // What paints behind a point: the first element under the logo with a ground that is not clear,
  // an svg shape by its fill and anything else by its background.
  const ground = (e) => {
    const cs = getComputedStyle(e);
    const c = e instanceof SVGElement ? (e instanceof SVGGraphicsElement && !(e instanceof SVGSVGElement) && !(e instanceof SVGGElement) ? cs.fill : "none") : cs.backgroundColor;
    const v = c && c !== "none" ? rgb(c) : null;
    return v && (v.length < 4 || v[3] > 0.5) ? v : null;
  };
  const r = logo.getBoundingClientRect(), f = fig.getBoundingClientRect();
  const color = rgb(getComputedStyle(logo.querySelector("path")).fill);
  const points = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 1, r.top + 1], [r.right - 1, r.top + 1], [r.left + 1, r.bottom - 1], [r.right - 1, r.bottom - 1]];
  const name = (e) => e.getAttribute("class") || e.tagName;
  const at = points.map(([x, y]) => {
    const stack = document.elementsFromPoint(x, y), i = stack.indexOf(logo);
    const over = stack.slice(0, Math.max(i, 0)).filter((e) => !logo.contains(e)).map(name);
    const back = stack.slice(i + 1).find((e) => ground(e));
    return { inStack: i >= 0, over, behind: back ? name(back) : null, contrast: back ? ratio(color, ground(back)) : 0 };
  });
  const plate = fig.querySelector(".rbchat-flow-plate");
  return {
    href: logo.getAttribute("href"), html: logo.outerHTML, logos: fig.querySelectorAll("a.bjs-powered-by").length,
    inside: r.left >= f.left && r.right <= f.right && r.top >= f.top && r.bottom <= f.bottom,
    at, plate: plate ? { ground: getComputedStyle(plate).backgroundColor, before: !!(plate.compareDocumentPosition(logo) & Node.DOCUMENT_POSITION_FOLLOWING) } : null,
  };
});

test("the logo is the library's, in the picture, and stands out in both themes", async () => {
  const bare = await bareLogo();
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  const hex = (h) => `rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(", ")})`;
  for (const theme of ["dark", "light"]) {
    if (theme === "light") {
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
      await page.waitForFunction(() => !document.querySelector(".rbchat-flow-plate") && !document.querySelector(".rbchat-flow-next"));
      await flown(page);
    }
    const logo = await logoAt(page);
    assert.equal(logo.logos, 1, `${theme}: one logo`);
    assert.equal(logo.href, bare.href, `${theme}: the link to the library's site`);
    assert.equal(logo.html, bare.html, `${theme}: the logo as the library draws it, unchanged`);
    assert.ok(logo.inside, `${theme}: the logo lies inside the figure`);
    for (const p of logo.at) {
      assert.ok(p.inStack, `${theme}: the logo is hit at each point ${JSON.stringify(logo.at)}`);
      assert.deepEqual(p.over, [], `${theme}: nothing of ours over the logo`);
      assert.ok(p.contrast >= 3, `${theme}: the logo stands out from what is behind it, ${p.contrast.toFixed(2)} against ${p.behind}`);
    }
    if (theme === "dark") {
      assert.ok(logo.plate, "dark: a plate behind the logo");
      assert.ok(logo.plate.before, "dark: the plate stands before the logo");
      assert.equal(logo.plate.ground, hex(LIGHT_GROUND), "dark: the plate is the light theme's ground");
      assert.ok(logo.at.every((p) => p.behind === "rbchat-flow-plate"), `dark: the plate is what is behind the logo ${JSON.stringify(logo.at)}`);
    } else assert.equal(logo.plate, null, "light: no plate");
  }
  await page.close();
});

// A slide drawn smaller than its own size, as a deck draws one on a small screen and the PDF
// export draws every one, scales everything in it, and a box measured on the screen is the
// scaled one. The plate is placed in the figure's own pixels, so it still lies under the logo,
// as far past each edge as on a page drawn at its size, and the band below the drawing still
// holds the logo.
test("the plate lies under the logo on a scaled slide", async () => {
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 }, scale: 0.8 });
  await flown(page);
  const at = await page.$eval(".rbchat-diagram", (fig) => {
    const flow = fig.querySelector(".rbchat-flow:not(.rbchat-flow-next)");
    const logo = flow.querySelector("a.bjs-powered-by"), plate = flow.querySelector(".rbchat-flow-plate");
    const k = flow.getBoundingClientRect().width / flow.offsetWidth;
    const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left / k, top: r.top / k, right: r.right / k, bottom: r.bottom / k }; };
    return { k, logo: box(logo), plate: plate && box(plate), flow: box(flow) };
  });
  assert.ok(Math.abs(at.k - 0.8) < 0.01, `the log is drawn at 0.8, measured ${at.k}`);
  assert.ok(at.plate, "a plate behind the logo");
  for (const side of ["left", "top"]) assert.ok(Math.abs(at.logo[side] - at.plate[side] - 4) < 1, `the plate reaches 4px past the logo's ${side}: ${JSON.stringify(at)}`);
  for (const side of ["right", "bottom"]) assert.ok(Math.abs(at.plate[side] - at.logo[side] - 4) < 1, `the plate reaches 4px past the logo's ${side}: ${JSON.stringify(at)}`);
  assert.ok(at.logo.bottom <= at.flow.bottom && at.logo.top >= at.flow.top, `the logo lies inside the drawing's box: ${JSON.stringify(at)}`);
  await page.close();
});

// ─── Links, stillness, the dialog and the file ─────────────────────────────────────────────

// The model page a link names, and the link an element of the drawing carries, if any.
const linkOf = (page, root, element) => page.$eval(root, (r, element) => {
  const g = r.querySelector(`.rbchat-flow:not(.rbchat-flow-next) .djs-element[data-element-id="${element}"]`);
  if (!g) return { drawn: false };
  const a = g.closest("a");
  return { drawn: true, href: a ? a.getAttribute("href") : null, label: a ? a.getAttribute("aria-label") : null };
}, element);
// The viewer's place and scale, as the transform of its viewport says them.
const viewOf = (page, root) => page.$eval(root, (r) => r.querySelector(".rbchat-flow:not(.rbchat-flow-next) .djs-container svg .viewport").getAttribute("transform") || "");
const scaleOf = (transform) => Number((transform.match(/matrix\(([^,\s]+)/) || [])[1] || 1);
const DIALOG = "dialog.rbmodal[open] .rbmodal-body";
const gateways = (xml) => [...xml.matchAll(/<(\w*Gateway) id="([^"]+)"/g)].map((m) => m[2]);
async function expanded(page) {
  await page.click(".rbchat-diagram .rbchat-diagram-full");
  // The dialog's drawing is shown only once it is whole and fitted.
  await page.waitForSelector(`${DIALOG} .rbchat-flow:not(.rbchat-flow-next) a.bjs-powered-by`);
}

test("an element of a flow is a link into the model and a gateway is none", async () => {
  const d = PICTURES["steps-file"];
  const { page } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  for (const e of d.elements) {
    const l = await linkOf(page, ".rbchat-diagram", e.element);
    assert.ok(l.drawn, `${e.element} is drawn`);
    assert.equal(l.href, `/model/?stage=expanded#${e.id}`, e.element);
    assert.ok(l.label, `${e.element} names what it links to`);
  }
  const gw = gateways(d.xml);
  assert.ok(gw.length > 0, "the fixture holds gateways");
  for (const g of gw) assert.equal((await linkOf(page, ".rbchat-diagram", g)).href, null, `${g} is no link`);
  // A name is the link color, as a Mermaid node's is.
  const step = d.elements.find((e) => d.xml.includes(`<task id="${e.element}"`));
  const color = await page.$eval(".rbchat-diagram-box", (box, step) => {
    const probe = document.createElement("span");
    probe.style.color = getComputedStyle(box).getPropertyValue("--c-mid").trim();
    box.appendChild(probe);
    const want = getComputedStyle(probe).color;
    probe.remove();
    return { want, text: getComputedStyle(box.querySelector(`.djs-element[data-element-id="${step}"] text`)).fill };
  }, step.element);
  assert.equal(color.text, color.want, "a step's name takes the link color");
  // A click on a step opens the graph at that step, as a click on a Mermaid node does.
  await page.$eval(`.rbchat-diagram .djs-element[data-element-id="${step.element}"]`, (g) => g.scrollIntoView({ block: "center" }));
  const box = await page.$eval(`.rbchat-diagram .djs-element[data-element-id="${step.element}"] .djs-visual rect`, (r) => { const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await page.mouse.click(box.x, box.y);
  await page.waitForSelector("iframe.rbchat-graph-frame");
  assert.match(await page.$eval("iframe.rbchat-graph-frame", (f) => f.getAttribute("src")), new RegExp(`#${step.id}$`));
  await page.close();
  // And so does the keyboard: from Expand, Tab walks the drawing's links, each a stop that is a
  // link and none that is the canvas, and Enter on a step's link opens the graph at that step.
  const other = d.elements.find((e) => e !== step && d.xml.includes(`<task id="${e.element}"`));
  const { page: keys } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(keys);
  await keys.focus(".rbchat-diagram .rbchat-diagram-full");
  const stops = [];
  for (let i = 0; i < 60; i++) {
    await keys.keyboard.press("Tab");
    const at = await keys.evaluate(() => {
      const a = document.activeElement, g = a && a.querySelector && a.querySelector(".djs-element[data-element-id]");
      return { tag: a ? a.localName : null, inFlow: !!(a && a.closest && a.closest(".rbchat-flow")), element: g ? g.getAttribute("data-element-id") : null };
    });
    stops.push(at);
    if (at.element === other.element || !at.inFlow) break;
  }
  assert.ok(stops.every((x) => x.tag === "a" && x.inFlow), `every stop in the drawing is a link: ${JSON.stringify(stops)}`);
  assert.equal(stops.at(-1).element, other.element, "Tab reaches the step's link");
  await keys.keyboard.press("Enter");
  await keys.waitForSelector("iframe.rbchat-graph-frame");
  assert.match(await keys.$eval("iframe.rbchat-graph-frame", (f) => f.getAttribute("src")), new RegExp(`#${other.id}$`));
  await keys.close();
});

test("in the column the wheel scrolls the page and a drag moves nothing", async () => {
  // A long answer under the picture, so the log has somewhere to scroll.
  const long = Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of a long answer.`).join("\n\n");
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: long }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  const at = await page.$eval(".rbchat-diagram .rbchat-flow", (f) => { f.scrollIntoView({ block: "center" }); const b = f.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 3 }; });
  const scrolled = () => page.$eval(".rbchat-log", (l) => l.scrollTop);
  const view = await viewOf(page, ".rbchat-diagram"), top = await scrolled();
  // Up, since the log stands at its end once the answer is placed.
  await page.mouse.move(at.x, at.y);
  await page.mouse.wheel(0, -240);
  await page.waitForFunction((t) => document.querySelector(".rbchat-log").scrollTop !== t, top);
  assert.equal(await viewOf(page, ".rbchat-diagram"), view, "the wheel leaves the drawing where it was");
  const now = await page.$eval(".rbchat-diagram .rbchat-flow", (f) => { const b = f.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 3 }; });
  await page.mouse.move(now.x, now.y);
  await page.mouse.down();
  await page.mouse.move(now.x + 90, now.y + 40, { steps: 6 });
  await page.mouse.up();
  assert.equal(await viewOf(page, ".rbchat-diagram"), view, "a drag leaves the drawing where it was");
  // A click on a gateway, which is no link, marks nothing: the column has no selection.
  const gate = gateways(PICTURES["steps-file"].xml)[0];
  const g = await page.$eval(`.rbchat-diagram .djs-element[data-element-id="${gate}"]`, (e) => { e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await page.mouse.click(g.x, g.y);
  assert.equal(await page.$$eval(".rbchat-diagram .selected", (els) => els.length), 0, "nothing is selected");
  assert.equal(await page.$eval(".rbchat-diagram .djs-container > svg", (svg) => svg.getAttribute("tabindex")), "-1", "the canvas is no stop for the keys");
  await page.close();
});

test("expanded, a flow zooms with the wheel and pans with a drag, and the widget's zoom is not shown", async () => {
  const d = PICTURES["steps-file"];
  const { page } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  await expanded(page);
  assert.equal(await page.$$eval("dialog.rbmodal[open] .rbchat-modal-zoom", (els) => els.filter((e) => e.offsetParent !== null).length), 0, "the widget's zoom is not shown");
  assert.equal(await page.$$eval(".rbchat-assistant .rbchat-diagram-box .rbchat-flow", (els) => els.length), 1, "the column keeps its own drawing");
  // Fitted on opening: the drawing lies inside the dialog's box.
  const fit = await page.$eval(DIALOG, (body) => {
    const box = body.querySelector(".rbchat-diagram-box").getBoundingClientRect(), drawn = body.querySelector(".djs-container svg .viewport").getBoundingClientRect();
    return { inside: drawn.left >= box.left - 0.5 && drawn.right <= box.right + 0.5 && drawn.top >= box.top - 0.5 && drawn.bottom <= box.bottom + 0.5, wide: drawn.width / box.width };
  });
  assert.ok(fit.inside && fit.wide > 0.5, JSON.stringify(fit));
  const step = d.elements.find((e) => d.xml.includes(`<task id="${e.element}"`));
  assert.equal((await linkOf(page, DIALOG, step.element)).href, `/model/?stage=expanded#${step.id}`, "the dialog's elements link too");
  const center = await page.$eval(`${DIALOG} .rbchat-diagram-box`, (b) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const before = await viewOf(page, DIALOG);
  // The wheel zooms with Ctrl or ⌘ held, as a trackpad's pinch does, the widget's own convention.
  await page.mouse.move(center.x, center.y);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -300);
  await page.keyboard.up("Control");
  await page.waitForFunction(([root, was]) => document.querySelector(`${root} .djs-container svg .viewport`).getAttribute("transform") !== was, [DIALOG, before]);
  const zoomed = await viewOf(page, DIALOG);
  assert.ok(scaleOf(zoomed) > scaleOf(before), `zoomed in: ${before} → ${zoomed}`);
  // A drag moves it, at the same scale.
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + 120, center.y + 60, { steps: 8 });
  await page.mouse.up();
  const panned = await viewOf(page, DIALOG);
  assert.notEqual(panned, zoomed, "a drag pans");
  assert.ok(Math.abs(scaleOf(panned) - scaleOf(zoomed)) < 1e-6, `a drag does not zoom: ${zoomed} → ${panned}`);
  assert.equal(await page.$$eval("iframe.rbchat-graph-frame", (els) => els.length), 0, "a drag that ends on a link opens nothing");
  // A theme switch while it is open draws both again from the file: the dialog's at the view the
  // visitor left it at, and every element of both still a link.
  await page.$$eval(".rbchat-flow", (els) => els.forEach((f) => { f.rbOld = true; }));
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await page.waitForFunction((root) => { const f = document.querySelector(`${root} .rbchat-flow:not(.rbchat-flow-next)`); return f && !f.rbOld; }, DIALOG);
  const after = await viewOf(page, DIALOG);
  assert.ok(Math.abs(scaleOf(after) - scaleOf(panned)) < 1e-6, `the visitor's zoom is kept: ${panned} → ${after}`);
  assert.equal((await linkOf(page, DIALOG, step.element)).href, `/model/?stage=expanded#${step.id}`, "the dialog's elements still link");
  await page.waitForFunction(() => { const f = document.querySelectorAll(".rbchat-assistant .rbchat-flow"); return f.length === 1 && !f[0].rbOld && !f[0].classList.contains("rbchat-flow-next"); });
  assert.equal((await linkOf(page, ".rbchat-assistant .rbchat-diagram", step.element)).href, `/model/?stage=expanded#${step.id}`, "the column's elements still link");
  await page.close();
});

test("closing the dialog leaves the picture in the column", async () => {
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  const state = () => page.$eval(".rbchat-assistant .rbchat-diagram", (fig) => {
    const f = fig.querySelector(".rbchat-flow");
    return { same: f.rbMark === true, height: f.style.height, view: f.querySelector(".djs-container svg .viewport").getAttribute("transform"), shapes: f.querySelectorAll(".djs-shape").length, inFigure: fig.contains(fig.querySelector(".rbchat-diagram-box")), flows: fig.querySelectorAll(".rbchat-flow").length };
  });
  await page.$eval(".rbchat-assistant .rbchat-diagram .rbchat-flow", (f) => { f.rbMark = true; });
  const before = await state();
  await expanded(page);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("dialog.rbmodal[open]"));
  assert.deepEqual(await state(), before, "the column's drawing is the one it was, where it was");
  assert.equal(await page.$$eval(".rbchat-flow", (els) => els.length), 1, "the dialog's drawing is gone");
  await page.close();
});

test("the logo stands out in the dialog in both themes", async () => {
  const bare = await bareLogo();
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  await expanded(page);
  for (const theme of ["dark", "light"]) {
    if (theme === "light") {
      // The theme changes while the dialog is open: the dialog's drawing is drawn again in it.
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
      await page.waitForFunction((root) => !document.querySelector(`${root} .rbchat-flow-plate`) && !document.querySelector(`${root} .rbchat-flow-next`), DIALOG);
      await page.waitForSelector(`${DIALOG} .rbchat-flow:not(.rbchat-flow-next) a.bjs-powered-by`);
    }
    const logo = await logoAt(page, DIALOG);
    assert.equal(logo.logos, 1, `${theme}: one logo in the dialog`);
    assert.equal(logo.html, bare.html, `${theme}: the logo as the library draws it`);
    assert.ok(logo.inside, `${theme}: the logo lies inside the dialog`);
    for (const p of logo.at) {
      assert.ok(p.inStack, `${theme}: the logo is hit ${JSON.stringify(logo.at)}`);
      assert.deepEqual(p.over, [], `${theme}: nothing of ours over the logo`);
      assert.ok(p.contrast >= 3, `${theme}: ${p.contrast.toFixed(2)} against ${p.behind}`);
    }
    if (theme === "dark") assert.ok(logo.plate && logo.at.every((p) => p.behind === "rbchat-flow-plate"), `dark: the plate is behind the logo ${JSON.stringify(logo.at)}`);
    else assert.equal(logo.plate, null, "light: no plate");
  }
  await page.close();
});

test("the file is saved under the flow's name", async () => {
  const d = PICTURES["steps-file"];
  const cases = [
    [d, "build-a-change.bpmn"],
    [{ ...d, title: null }, "flow.bpmn"],
    [{ ...d, title: "Prüfe die Änderung" }, "prüfe-die-änderung.bpmn"],
    [{ ...d, title: "변경 빌드" }, "변경-빌드.bpmn"],
    [{ ...d, title: "× ÷" }, "flow.bpmn"],
  ];
  for (const [picture, name] of cases) {
    const { page } = await asked([["diagram", picture], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
    await flown(page);
    // Under the picture, not in its caption.
    const where = await page.$eval(".rbchat-diagram", (fig) => {
      const save = fig.querySelector(".rbchat-diagram-save"), box = fig.querySelector(".rbchat-diagram-box");
      return { text: save.textContent, inCaption: !!save.closest("figcaption"), under: !!(box.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING) && save.getBoundingClientRect().top >= box.getBoundingClientRect().bottom - 0.5 };
    });
    assert.deepEqual(where, { text: "Save the file", inCaption: false, under: true }, name);
    // The address made for the file, and whether it was given back.
    await page.evaluate(() => {
      const make = URL.createObjectURL.bind(URL), give = URL.revokeObjectURL.bind(URL);
      window.made = []; window.given = [];
      URL.createObjectURL = (b) => { const u = make(b); window.made.push(u); return u; };
      URL.revokeObjectURL = (u) => { window.given.push(u); return give(u); };
    });
    const [download] = await Promise.all([page.waitForEvent("download"), page.click(".rbchat-diagram .rbchat-diagram-save")]);
    assert.equal(download.suggestedFilename(), name);
    assert.equal(fs.readFileSync(await download.path(), "utf8"), d.xml, "the file's bytes, unchanged");
    // Given back a moment later; the page's policy would refuse a fetch of it either way, so the
    // record of the call is what is read.
    await page.waitForFunction(() => window.made.length === 1 && window.given.includes(window.made[0]));
    await page.close();
  }
  // A picture drawn from its source alone offers no file.
  const { page } = await asked([["diagram", PICTURES.steps], ["text", { text: "A flow." }]]);
  await page.waitForSelector(".rbchat-diagram-box svg a");
  assert.equal(await page.$$eval(".rbchat-diagram-save", (els) => els.length), 0);
  await page.close();
});

test("Expand pressed before the viewer has arrived opens the flow's own dialog once it does", async () => {
  let release;
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 }, hold: new Promise((r) => { release = r; }) });
  await page.waitForSelector(".rbchat-diagram .rbchat-diagram-full");
  assert.equal(await page.$$eval(".rbchat-flow:not(.rbchat-flow-next)", (els) => els.length), 0, "nothing drawn yet");
  await page.click(".rbchat-diagram .rbchat-diagram-full");
  await page.waitForSelector("dialog.rbmodal[open] .rbchat-flow-box");
  release();
  await page.waitForSelector(`${DIALOG} .rbchat-flow:not(.rbchat-flow-next) a.bjs-powered-by`);
  await flown(page);
  const s = await page.evaluate(() => ({
    zoom: [...document.querySelectorAll("dialog.rbmodal[open] .rbchat-modal-zoom")].filter((e) => e.offsetParent !== null).length,
    columnBox: !!document.querySelector(".rbchat-assistant .rbchat-diagram .rbchat-diagram-box .rbchat-flow"),
    moved: [...document.querySelectorAll(".rbchat-flow svg")].some((svg) => svg.style.transform),
    flows: document.querySelectorAll(".rbchat-flow").length,
  }));
  assert.deepEqual(s, { zoom: 0, columnBox: true, moved: false, flows: 2 }, "the dialog's own drawing, no zoom bar, the column's box in the column");
  await page.close();
});

test("Expand pressed before a viewer that never arrives shows the picture from its source", async () => {
  let release;
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 }, viewer: false, hold: new Promise((r) => { release = r; }) });
  await page.waitForSelector(".rbchat-diagram .rbchat-diagram-full");
  await page.click(".rbchat-diagram .rbchat-diagram-full");
  await page.waitForSelector("dialog.rbmodal[open] .rbchat-flow-box");
  release();
  await page.waitForSelector("dialog.rbmodal[open] .rbchat-diagram-box svg[aria-roledescription]");
  assert.equal(await page.$$eval("dialog.rbmodal[open] .rbchat-modal-zoom", (els) => els.length), 1, "the widget's zoom, as for any picture");
  assert.equal(await page.$$eval(".rbchat-flow, .rbchat-flow-box, .rbchat-diagram-failed", (els) => els.length), 0, "nothing of the viewer and no failure");
  await page.close();
});

test("in the dialog a flow answers to +, - and 0, and three openings leave nothing behind", async () => {
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  for (let i = 0; i < 3; i++) {
    await expanded(page);
    assert.equal(await page.$$eval(".rbchat-flow-box", (els) => els.length), 1, `opening ${i + 1}: one box`);
    if (i === 0) {
      const fit = await viewOf(page, DIALOG);
      await page.keyboard.press("+");
      const bigger = await viewOf(page, DIALOG);
      assert.ok(scaleOf(bigger) > scaleOf(fit), `+ zooms in: ${fit} → ${bigger}`);
      await page.keyboard.press("-");
      await page.keyboard.press("-");
      assert.ok(scaleOf(await viewOf(page, DIALOG)) < scaleOf(bigger), "- zooms out");
      await page.keyboard.press("0");
      assert.equal(await viewOf(page, DIALOG), fit, "0 fits it again");
    }
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("dialog.rbmodal[open]"));
  }
  assert.equal(await page.$$eval(".rbchat-flow-box", (els) => els.length), 0, "no box is left in the dialog");
  await page.close();
});

test("a theme switch keeps the keys' focus on the same element in the dialog", async () => {
  const d = PICTURES["steps-file"];
  const step = d.elements.find((e) => d.xml.includes(`<task id="${e.element}"`));
  const { page } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  await expanded(page);
  await page.$eval(`${DIALOG} .djs-element[data-element-id="${step.element}"]`, (g) => { g.closest(".rbchat-flow").rbOld = true; g.closest("a").focus(); });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await page.waitForFunction((root) => { const f = document.querySelector(`${root} .rbchat-flow:not(.rbchat-flow-next)`); return f && !f.rbOld; }, DIALOG);
  const focus = await page.evaluate(() => {
    const a = document.activeElement, g = a && a.querySelector && a.querySelector(".djs-element[data-element-id]");
    return { inDialog: !!(a && a.closest && a.closest("dialog.rbmodal[open]")), inNew: !!(a && a.closest && a.closest(".rbchat-flow") && !a.closest(".rbchat-flow").rbOld), element: g ? g.getAttribute("data-element-id") : null };
  });
  assert.deepEqual(focus, { inDialog: true, inNew: true, element: step.element });
  await page.close();
});

// ─── The success path ──────────────────────────────────────────────────────────────────────

// The answer names its success path by the file's ids, nodes and lines; drawn from the file,
// each is marked green. The green is the terminal's `--t-good` where the picture stands, or the
// dark theme's where a page defines none, as chat.css falls back to it.
const SUCCESS = PICTURES["steps-file"].success.elements;
const GREEN_SENTENCE = "A green line runs the shortest way to an end where the flow does what it is for.";
const COLUMN = ".rbchat-assistant .rbchat-diagram-box";
// An element of the flow's file by its name, and the line from one element into another.
const named = (xml, name) => xml.match(new RegExp(`<\\w+ id="([^"]+)" name="${name}"`))[1];
const lineInto = (xml, into, from) => [...xml.matchAll(/<sequenceFlow id="([^"]+)"[^>]*?sourceRef="([^"]+)" targetRef="([^"]+)"/g)].find((m) => m[3] === into && m[2].includes(from.replace(/^Step_/, "")))[1];
// What is marked in the drawing under `root`, and how three of its elements and one line off the
// path look there, as the browser computes them; the green and the gray read where the box stands.
const pathLook = (page, root, at) => page.$eval(root, (box, at) => {
  const drawing = box.querySelector(".rbchat-flow:not(.rbchat-flow-next)");
  const probe = document.createElement("span");
  box.appendChild(probe);
  const color = (token, fallback) => { probe.style.color = getComputedStyle(box).getPropertyValue(token).trim() || fallback; return getComputedStyle(probe).color; };
  const green = color("--t-good", "#86C79A"), gray = color("--dim", "");
  probe.remove();
  const g = (id) => [...drawing.querySelectorAll(".djs-element[data-element-id]")].find((x) => x.getAttribute("data-element-id") === id);
  const line = (id) => {
    const p = g(id).querySelector(":scope > .djs-visual > path"), cs = getComputedStyle(p), m = /#([^"')]+)/.exec(cs.markerEnd);
    const head = m && drawing.querySelector(`marker[id="${CSS.escape(m[1])}"] > *`);
    return { stroke: cs.stroke, width: cs.strokeWidth, head: head ? getComputedStyle(head).fill : null };
  };
  const shape = (id, tag) => { const s = g(id).querySelector(`:scope > .djs-visual > ${tag}`), cs = getComputedStyle(s); return { stroke: cs.stroke, width: cs.strokeWidth, own: s.style.strokeWidth }; };
  return {
    green, gray,
    marked: [...drawing.querySelectorAll(".djs-element.rbchat-success")].map((x) => x.getAttribute("data-element-id")).sort(),
    line: line(at.line), task: shape(at.task, "rect"), gateway: shape(at.gateway, "polygon"), end: shape(at.end, "circle"), off: line(at.off),
  };
}, at);
// The elements the look is read from, by their names and their places on the path.
function pathElements() {
  const xml = PICTURES["steps-file"].xml, review = named(xml, "Review the change");
  return {
    line: SUCCESS.find((id) => id.startsWith("Sequence_")),
    task: named(xml, "Write the change"),
    gateway: SUCCESS.find((id) => id.startsWith("Gateway_")),
    end: named(xml, "Change handed to release"),
    off: lineInto(xml, named(xml, "Fix the findings"), review),
  };
}
function assertGreen(look, where) {
  const s = JSON.stringify(look);
  assert.deepEqual(look.marked, [...SUCCESS].sort(), `${where}: every id on the path is marked, and nothing else`);
  assert.notEqual(look.green, look.gray, `${where}: the green is not the line's gray ${s}`);
  assert.deepEqual(look.line, { stroke: look.green, width: "3px", head: look.green }, `${where}: a line on the path, its arrowhead with it`);
  assert.deepEqual({ stroke: look.task.stroke, width: look.task.width }, { stroke: look.green, width: "2.5px" }, `${where}: a task on the path`);
  assert.deepEqual({ stroke: look.gateway.stroke, width: look.gateway.width }, { stroke: look.green, width: "2.5px" }, `${where}: a gateway on the path`);
  assert.deepEqual({ stroke: look.end.stroke, width: look.end.width }, { stroke: look.green, width: look.end.own }, `${where}: the end event keeps its own width`);
  assert.notEqual(look.end.own, "2.5px", `${where}: the end event's own border is the heavy one`);
  assert.deepEqual(look.off, { stroke: look.gray, width: "2px", head: look.gray }, `${where}: the line to Fix the findings keeps the viewer's gray`);
}

test("a flow's success path is green in the column and in the dialog", async () => {
  const d = PICTURES["steps-file"], at = pathElements();
  assert.ok(SUCCESS.includes(at.task) && SUCCESS.includes(at.end) && SUCCESS.includes(at.gateway) && !SUCCESS.includes(at.off), "the fixture's path runs as the test reads it");
  for (const theme of ["dark", "light"]) {
    const { page, errors } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { theme, viewport: { width: 1280, height: 900 } });
    await flown(page);
    assertGreen(await pathLook(page, COLUMN, at), `${theme}, the column`);
    await expanded(page);
    assertGreen(await pathLook(page, DIALOG, at), `${theme}, the dialog`);
    // Each drawing points its lines at arrowheads of its own.
    const ids = await page.$$eval(".rbchat-success-marker", (els) => els.map((m) => m.id));
    assert.equal(new Set(ids).size, ids.length, `${theme}: no two copies share an id`);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

// A call and a collapsed sub-process on the path, made in memory from two of the file's tasks: the
// answer's xml is edited and its ids stay, so `success.elements` still names them.
test("a call on the path keeps its heavy border, a collapsed sub-process its marker", async () => {
  const d = PICTURES["steps-file"], xml = d.xml, call = named(xml, "Write the change"), sub = named(xml, "Review the change"), plain = named(xml, "Write the draft page");
  assert.ok(SUCCESS.includes(call) && SUCCESS.includes(sub) && SUCCESS.includes(plain), "the three are on the path");
  const task = (id) => xml.match(new RegExp(`<task id="${id}"[\\s\\S]*?</task>`))[0];
  const edited = xml
    .replace(task(call), task(call).replace("<task ", "<callActivity ").replace("</task>", "</callActivity>"))
    .replace(task(sub), task(sub).replace("<task ", "<subProcess ").replace("</task>", "</subProcess>"))
    .replace(new RegExp(`(<[\\w:]*Shape id="${sub}_di" bpmnElement="${sub}")`), '$1 isExpanded="false"');
  assert.notEqual(edited, xml);
  const look = (page, root) => page.$eval(root, (box, { call, sub, plain }) => {
    const drawing = box.querySelector(".rbchat-flow:not(.rbchat-flow-next)");
    const visual = (id) => [...drawing.querySelectorAll(".djs-element[data-element-id]")].find((x) => x.getAttribute("data-element-id") === id).querySelector(":scope > .djs-visual");
    const read = (r) => { const cs = getComputedStyle(r); return { stroke: cs.stroke, width: cs.strokeWidth }; };
    const probe = document.createElement("span");
    box.appendChild(probe);
    probe.style.color = getComputedStyle(box).getPropertyValue("--t-good").trim() || "#86C79A";
    const green = getComputedStyle(probe).color;
    probe.remove();
    const rects = (id) => [...visual(id).querySelectorAll("rect")];
    const subRects = rects(sub);
    return { green, call: read(visual(call).querySelector(":scope > rect")), plain: read(visual(plain).querySelector(":scope > rect")), sub: read(subRects[0]),
      marker: subRects.length > 1 ? read(subRects[1]) : null, markerOwn: subRects.length > 1 ? subRects[1].style.cssText : null, rects: subRects.length };
  }, { call, sub, plain });
  const check = (l, where) => {
    const s = JSON.stringify(l);
    assert.deepEqual(l.call, { stroke: l.green, width: "5px" }, `${where}: a call on the path is green at its own width ${s}`);
    assert.deepEqual(l.plain, { stroke: l.green, width: "2.5px" }, `${where}: a task on the path is 2.5px ${s}`);
    assert.deepEqual(l.sub, { stroke: l.green, width: "2.5px" }, `${where}: the sub-process border is green at 2.5px ${s}`);
    assert.equal(l.rects, 2, `${where}: the sub-process draws its border and its marker box ${s}`);
    assert.notEqual(l.marker.stroke, l.green, `${where}: the marker box is not green ${s}`);
    assert.notEqual(l.marker.width, "2.5px", `${where}: the marker box keeps the viewer's width ${s}`);
  };
  const { page, errors } = await asked([["diagram", { ...d, xml: edited }], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  check(await look(page, COLUMN), "the column");
  await expanded(page);
  check(await look(page, DIALOG), "the dialog");
  assert.deepEqual(errors, []);
  await page.close();
});

test("a flow without a path, or drawn from its source, shows none", async () => {
  const { success, ...bare } = PICTURES["steps-file"];
  assert.ok(success.elements.length > 0);
  const cases = [
    ["a path with no elements", { ...bare, success: { ways: [], elements: [] } }],
    ["no success at all", bare],
    ["elements the file lacks", { ...bare, success: { ways: success.ways, elements: ["Step_none", "Sequence_Step_none_Step_none"] } }],
    ["a success that is no object", { ...bare, success: "every way" }],
  ];
  for (const [name, d] of cases) {
    const { page, errors } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
    await flown(page);
    assert.equal(await page.$$eval(".rbchat-success, .rbchat-success-marker", (els) => els.length), 0, `${name}: nothing marked in the column`);
    await expanded(page);
    assert.equal(await page.$$eval(".rbchat-success, .rbchat-success-marker", (els) => els.length), 0, `${name}: nothing marked in the dialog`);
    assert.deepEqual(errors, [], name);
    await page.close();
  }
  // A flow with no file is drawn from its source, which holds no ids to mark.
  const { page, errors, requests } = await asked([["diagram", PICTURES.steps], ["text", { text: "Credit a charge." }]]);
  await drawnFromSource(page, PICTURES.steps, requests);
  assert.equal(await page.$$eval(".rbchat-success, .rbchat-success-marker", (els) => els.length), 0, "nothing marked in a picture from its source");
  assert.deepEqual(errors, []);
  await page.close();
});

test("a marked service task's gear keeps the viewer's look, and an event's border is green", async () => {
  const d = PICTURES["steps-file"], xml = d.xml, at = pathElements();
  const id = named(xml, "Run the suite");
  assert.ok(xml.includes(`<serviceTask id="${id}"`) && SUCCESS.includes(id), "a service task on the path");
  const { page } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  await expanded(page);
  const look = await page.$eval(DIALOG, (box, [id, ev]) => {
    const g = (x) => [...box.querySelectorAll(".djs-element[data-element-id]")].find((e) => e.getAttribute("data-element-id") === x);
    const probe = document.createElement("span");
    box.appendChild(probe);
    probe.style.color = getComputedStyle(box).getPropertyValue("--t-good").trim() || "#86C79A";
    const green = getComputedStyle(probe).color;
    probe.remove();
    const visual = g(id).querySelector(":scope > .djs-visual");
    const gears = [...visual.children].filter((c) => c.tagName === "circle").map((c) => getComputedStyle(c).stroke);
    const rect = getComputedStyle(visual.querySelector(":scope > rect:first-child"));
    const border = getComputedStyle(g(ev).querySelector(":scope > .djs-visual > circle:first-child")).stroke;
    return { green, gears, rect: { stroke: rect.stroke, width: rect.strokeWidth }, border };
  }, [id, at.end]);
  assert.ok(look.gears.length > 0, "the task draws gear circles");
  for (const g of look.gears) assert.notEqual(g, look.green, `a gear circle keeps the viewer's look ${JSON.stringify(look)}`);
  assert.deepEqual(look.rect, { stroke: look.green, width: "2.5px" }, "its border is green");
  assert.equal(look.border, look.green, "an event's border circle is green");
  await page.close();
});

test("a theme change draws the path again in the other green", async () => {
  const d = PICTURES["steps-file"], at = pathElements();
  for (const open of [false, true]) {
    const { page } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { theme: "dark", viewport: { width: 1280, height: 900 } });
    await flown(page);
    if (open) await expanded(page);
    const root = open ? DIALOG : COLUMN, where = open ? "the dialog" : "the column";
    const dark = await pathLook(page, root, at);
    assertGreen(dark, `${where}, dark`);
    await page.$eval(root, (box) => { box.querySelector(".rbchat-flow:not(.rbchat-flow-next)").rbOld = true; });
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    // The drawing that replaces the old one is whole before it shows.
    await page.waitForFunction((root) => { const f = document.querySelector(`${root} .rbchat-flow:not(.rbchat-flow-next)`); return f && !f.rbOld && f.querySelector("a.bjs-powered-by"); }, root);
    const light = await pathLook(page, root, at);
    assertGreen(light, `${where}, light`);
    if (open) {
      assert.equal(await page.$eval(SWITCH, (b) => b.offsetParent !== null), true, "the switch is still visible after the redraw");
      assert.equal(await page.$eval(SWITCH, (b) => b.getAttribute("aria-pressed")), "true", "and still pressed");
    }
    assert.notEqual(light.green, dark.green, `${where}: the other theme's green`);
    await page.close();
  }
});

test("a file given up takes its path's ids with it", async () => {
  const { page } = await asked([["text", { text: "Nothing drawn." }]]);
  const kept = await page.evaluate((d) => {
    const turns = [{ role: "assistant", content: "x", diagrams: [d] }];
    const gave = window.rbChat.giveUpFile(turns);
    return { gave, copy: turns[0].diagrams[0], event: d };
  }, PICTURES["steps-file"]);
  assert.equal(kept.gave, true);
  assert.deepEqual(kept.copy.success, { ways: PICTURES["steps-file"].success.ways }, "the copy keeps the ways and no ids");
  assert.deepEqual(kept.event.success, PICTURES["steps-file"].success, "the event the figure drew from keeps its path");
  await page.close();
});

test("the reading line says what the green is", async () => {
  const { success, ...bare } = PICTURES["steps-file"];
  assert.ok(success);
  const reading = (page) => page.$eval(".rbchat-diagram-reading", (p) => p.textContent);
  {
    const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]]);
    await flown(page);
    await page.waitForFunction((s) => document.querySelector(".rbchat-diagram-reading").textContent.endsWith(s), GREEN_SENTENCE);
    assert.ok((await reading(page)).startsWith("Read it left to right."), "after the shape's own sentence");
    // The sentence describes a green line, so it shows only while the line does.
    const shown = () => page.$eval(".rbchat-success-reading", (s) => getComputedStyle(s).display !== "none");
    assert.equal(await shown(), true, "shown while the path shows");
    await page.evaluate(() => document.documentElement.setAttribute("data-chat-success", "off"));
    assert.equal(await shown(), false, "hidden while the switch is off");
    await page.evaluate(() => document.documentElement.removeAttribute("data-chat-success"));
    assert.equal(await shown(), true, "shown again when it is on");
    await page.close();
  }
  for (const [name, d, drawn] of [["a flow with no path", bare, flown], ["a flow from its source", PICTURES.steps, (p) => p.waitForSelector(".rbchat-diagram-box svg a")]]) {
    const { page } = await asked([["diagram", d], ["text", { text: "A flow." }]]);
    await drawn(page);
    assert.ok(!(await reading(page)).includes(GREEN_SENTENCE), name);
    await page.close();
  }
});

// ─── The switch ────────────────────────────────────────────────────────────────────────────

const SWITCH = `dialog.rbmodal[open] .rbchat-success-switch`;
const attr = (page) => page.evaluate(() => document.documentElement.getAttribute("data-chat-success"));
const keptKey = (page) => page.evaluate(() => localStorage.getItem("chat-success"));
test("the dialog's switch turns the success path off and on, and is kept", async () => {
  const d = PICTURES["steps-file"], at = pathElements();
  const { page, errors } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  await expanded(page);
  assert.equal(await page.$$eval(`dialog.rbmodal[open] .rbmodal-head .rbchat-success-switch, ${SWITCH}`, (els) => new Set(els).size), 1, "one switch in the head");
  assert.equal(await page.$eval(SWITCH, (b) => b.textContent), "Success path");
  assert.equal(await page.$eval(SWITCH, (b) => b.getAttribute("aria-pressed")), "true");
  assert.equal(await page.$eval(SWITCH, (b) => b.getAttribute("data-tip")), "Success path on or off \u00b7 s");
  assertGreen(await pathLook(page, DIALOG, at), "on, the dialog");
  const off = async (where) => {
    assert.equal(await attr(page), "off", `${where}: the root says off`);
    assert.equal(await page.$eval(SWITCH, (b) => b.getAttribute("aria-pressed")), "false", `${where}: unpressed`);
    assert.equal(await keptKey(page), "off", `${where}: kept`);
    for (const root of [DIALOG, COLUMN]) {
      const look = await pathLook(page, root, at);
      assert.deepEqual({ stroke: look.line.stroke, head: look.line.head }, { stroke: look.gray, head: look.gray }, `${where}: the marked line is the viewer's gray in ${root}`);
    }
  };
  await page.click(SWITCH);
  await off("a click");
  // A fresh page in the same context draws the flow with the path off and the switch unpressed.
  await page.reload();
  await flown(page);
  assert.equal(await attr(page), "off", "the next page starts off");
  await expanded(page);
  assert.equal(await page.$eval(SWITCH, (b) => b.getAttribute("aria-pressed")), "false");
  const look = await pathLook(page, DIALOG, at);
  assert.equal(look.line.stroke, look.gray, "drawn with the path off");
  await page.click(SWITCH);
  assert.equal(await attr(page), null, "a second click turns it on");
  assert.equal(await keptKey(page), null, "and removes the key");
  assertGreen(await pathLook(page, DIALOG, at), "on again, the dialog");
  assertGreen(await pathLook(page, COLUMN, at), "on again, the column");
  // The key does the same.
  await page.keyboard.press("s");
  assert.equal(await attr(page), "off", "s turns it off");
  assert.equal(await keptKey(page), "off");
  await page.keyboard.press("s");
  assert.equal(await attr(page), null, "s turns it on");
  assert.equal(await keptKey(page), null);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the switch is named by its word alone and offers its key", async () => {
  for (const [lang, word] of [["en", "Success path"], ["de", "Erfolgspfad"]]) {
    const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
    await flown(page);
    await page.evaluate((l) => document.documentElement.setAttribute("lang", l), lang);
    await expanded(page);
    assert.equal(await page.$eval(SWITCH, (b) => b.getAttribute("aria-label")), word, `${lang}: the name is the word alone`);
    assert.equal(await page.$eval(SWITCH, (b) => b.getAttribute("aria-keyshortcuts")), "s", `${lang}: the key`);
    await page.close();
  }
});

test("a focused switch shows a focus ring", async () => {
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  await expanded(page);
  assert.equal(await page.$eval(SWITCH, (b) => b.getAttribute("aria-pressed")), "true");
  await page.focus(SWITCH);
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  assert.equal(await page.$eval(SWITCH, (b) => b === document.activeElement && b.matches(":focus-visible")), true, "focused by keyboard");
  assert.equal(await page.$eval(SWITCH, (b) => getComputedStyle(b).outlineStyle), "solid");
  await page.close();
});

test("no switch for a flow without a path, or another picture", async () => {
  const { success, ...bare } = PICTURES["steps-file"];
  const cases = [["a path with no elements", { ...bare, success: { ways: [], elements: [] } }], ["no success at all", bare]];
  for (const [name, d] of cases) {
    const { page, errors } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
    await flown(page);
    await expanded(page);
    assert.equal(await page.$$eval(".rbchat-success-switch", (els) => els.length), 0, name);
    assert.deepEqual(errors, [], name);
    await page.close();
  }
  for (const [name, d] of [["a flow from its source", PICTURES.steps], ["a process picture", PICTURES.process]]) {
    const { page } = await asked([["diagram", d], ["text", { text: "A picture." }]], { viewport: { width: 1280, height: 900 } });
    await page.waitForSelector(".rbchat-diagram-box svg a");
    await page.click(".rbchat-diagram .rbchat-diagram-full");
    await page.waitForSelector("dialog.rbmodal[open] .rbchat-diagram-box svg a");
    assert.equal(await page.$$eval(".rbchat-success-switch", (els) => els.length), 0, name);
    await page.close();
  }
});

test("a path naming ids the drawing lacks shows no switch", async () => {
  const { success, ...bare } = PICTURES["steps-file"];
  const { page } = await asked([["diagram", { ...bare, success: { ways: [], elements: ["Step_none"] } }], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  await expanded(page);
  assert.equal(await page.$$eval(".rbchat-success-switch", (els) => els.filter((e) => e.offsetParent !== null).length), 0, "none shows");
  await page.keyboard.press("s");
  assert.equal(await attr(page), null, "and s does nothing");
  await page.close();
});

test("s does nothing in a flow without a path after one with a path was open", async () => {
  const { success, ...bare } = PICTURES["steps-file"];
  const page = await talked([[["diagram", PICTURES["steps-file"]], ["text", { text: "A path." }]], [["diagram", bare], ["text", { text: "No path." }]]]);
  await page.waitForFunction(() => document.querySelectorAll(".rbchat-diagram-box .rbchat-flow:not(.rbchat-flow-next) a.bjs-powered-by").length === 2);
  await page.locator(".rbchat-diagram .rbchat-diagram-full").nth(0).click();
  await page.waitForSelector(`${DIALOG} .rbchat-flow:not(.rbchat-flow-next) a.bjs-powered-by`);
  assert.equal(await page.$$eval(".rbchat-success-switch", (els) => els.filter((e) => e.offsetParent !== null).length), 1, "the first flow shows it");
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog.rbmodal[open]", { state: "detached" });
  // Pressed as the dialog opens, before its drawing is whole, where the old switch's state stood.
  await page.evaluate(() => new Promise((done) => {
    const watch = new MutationObserver(() => {
      const dialog = document.querySelector("dialog.rbmodal[open]");
      if (!dialog) return;
      watch.disconnect();
      dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "s", bubbles: true }));
      done();
    });
    watch.observe(document.body, { subtree: true, childList: true, attributes: true });
    document.querySelectorAll(".rbchat-diagram .rbchat-diagram-full")[1].click();
  }));
  await page.waitForSelector(`${DIALOG} .rbchat-flow:not(.rbchat-flow-next) a.bjs-powered-by`);
  assert.equal(await attr(page), null, "s changes nothing");
  assert.equal(await keptKey(page), null, "and keeps nothing");
  await page.close();
});

test("the switch works where storage refuses", async () => {
  const at = pathElements();
  const { page, errors } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  await page.evaluate(() => { Storage.prototype.setItem = function () { throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); }; });
  await expanded(page);
  await page.click(SWITCH);
  assert.equal(await attr(page), "off");
  assert.equal(await page.$eval(SWITCH, (b) => b.getAttribute("aria-pressed")), "false");
  const look = await pathLook(page, DIALOG, at);
  assert.equal(look.line.stroke, look.gray, "off for the page");
  await page.keyboard.press("s");
  assert.equal(await attr(page), null, "and on again");
  assert.deepEqual(errors, []);
  await page.close();
});

test("the switch shows the hand and the path does not", async () => {
  const at = pathElements();
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  await expanded(page);
  assert.equal(await page.$eval(SWITCH, (b) => getComputedStyle(b).cursor), "pointer");
  // A marked element's cursor is its unmarked neighbor's, whichever that is.
  const cursors = () => page.$eval(DIALOG, (box, at) => {
    const g = (id) => box.querySelector(`.djs-element[data-element-id="${id}"]`);
    const of = (id) => getComputedStyle(g(id).querySelector(":scope > .djs-visual > :is(rect,path,polygon,circle)")).cursor;
    return { marked: of(at.line), off: of(at.off) };
  }, at);
  const on = await cursors();
  assert.equal(on.marked, on.off, "a marked line shows what an unmarked one does");
  await page.close();
});

// ─── Kept for the session ──────────────────────────────────────────────────────────────────

// A conversation of several answers, one question each, on a fresh tab; `init` runs in the page
// before anything of it does.
async function talked(answers, { init, viewport = { width: 1280, height: 900 } } = {}) {
  state.queue = answers.map((events) => [...events, ["done", { model: null, spent: 1, dayLeft: 1 }]]);
  state.viewer = true; state.hold = null;
  const page = await browser.newPage({ viewport });
  if (init) await page.addInitScript(init[0], init[1]);
  await page.goto(base + "/widget");
  await page.click(".rbchat-open");
  for (let i = 0; i < answers.length; i++) {
    await page.fill(".rbchat-form textarea", `question ${i + 1}`);
    await page.press(".rbchat-form textarea", "Enter");
    await page.waitForFunction((n) => document.querySelectorAll(".rbchat-assistant[aria-live]").length === n, i + 1);
  }
  return page;
}
// A store that refuses a write, as a browser's does when it is full, once the store's whole size,
// keys and values, would pass `window.rbLimit`, which a test may move while the page runs. The
// first limit is passed into the page as data, where Infinity does not survive, so "no limit" is
// a number no store reaches.
const refuseAbove = (limit) => {
  window.rbLimit = limit;
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    if (this === window.sessionStorage) {
      let size = String(key).length + String(value).length;
      for (let i = 0; i < this.length; i++) { const k = this.key(i); if (k !== key) size += k.length + this.getItem(k).length; }
      if (size > window.rbLimit) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    }
    return set.call(this, key, value);
  };
};
const storeSize = (page, key) => page.evaluate((key) => { const v = sessionStorage.getItem(key); return v === null ? 0 : key.length + v.length; }, key);
// The next question of a conversation asked, and its answer finished.
async function askNext(page, n) {
  await page.fill(".rbchat-form textarea", `question ${n}`);
  await page.press(".rbchat-form textarea", "Enter");
  await page.waitForFunction((n) => document.querySelectorAll(".rbchat-assistant[aria-live]").length === n, n);
}
// Every flow drawn by the viewer, in the order of the answers, fitted and whole.
const flowsDrawn = (page, n) => page.waitForFunction((n) => {
  const f = [...document.querySelectorAll(".rbchat-assistant .rbchat-flow:not(.rbchat-flow-next)")];
  return f.length === n && f.every((x) => x.style.height !== "" && x.querySelector("a.bjs-powered-by"));
}, n);

test("a flow comes back after a reload, drawn from its file", async () => {
  const d = PICTURES["steps-file"];
  const step = d.elements.find((e) => d.xml.includes(`<task id="${e.element}"`));
  const page = await talked([[["diagram", d], ["text", { text: "Build a change." }]]]);
  await flowsDrawn(page, 1);
  await page.reload();
  await flowsDrawn(page, 1);
  assert.equal(await page.$$eval(".rbchat-diagram-box svg[aria-roledescription]", (els) => els.length), 0, "no Mermaid picture");
  assert.equal((await linkOf(page, ".rbchat-diagram", step.element)).href, `/model/?stage=expanded#${step.id}`, "its elements link again");
  assert.equal(await page.$$eval(".rbchat-diagram-save", (els) => els.length), 1, "its file can be saved again");
  assertFitted(await placed(page), "after the reload");
  // Expanded, it opens in the dialog's own viewer, as before the reload.
  await expanded(page);
  assert.equal(await page.$$eval(`${DIALOG} .rbchat-flow-box .djs-container`, (els) => els.length), 1, "the dialog's own viewer");
  assert.equal(await page.$$eval("dialog.rbmodal[open] .rbchat-modal-zoom", (els) => els.filter((e) => e.offsetParent !== null).length), 0, "and no widget zoom");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("dialog.rbmodal[open]"));
  // Behind a closed panel it is drawn into a log with no width, and fitted once the panel opens.
  await page.click(".rbchat-close");
  await page.reload();
  await page.waitForSelector(".rbchat-assistant .rbchat-flow:not(.rbchat-flow-next)", { state: "attached" });
  await page.click(".rbchat-open");
  await flowsDrawn(page, 1);
  assertFitted(await placed(page), "once the panel opens");
  await page.close();
});

test("a flow's drawing is not kept among the pictures", async () => {
  const page = await talked([[["diagram", PICTURES["steps-file"]], ["diagram", PICTURES.process], ["text", { text: "Two pictures." }]]]);
  await flowsDrawn(page, 1);
  await page.waitForSelector(".rbchat-diagram-box svg[aria-roledescription]");
  const kept = await page.evaluate(() => JSON.parse(sessionStorage.getItem("chat-pictures") || "[]"));
  assert.equal(kept.length, 1, "the Mermaid picture is kept as its drawing");
  assert.ok(kept.every((p) => !/djs-container|bjs-powered-by/.test(p.html)), "and the flow's is not");
  const turn = await page.evaluate(() => JSON.parse(sessionStorage.getItem("chat")).turns.find((t) => t.role === "assistant"));
  assert.equal(turn.diagrams[0].xml, PICTURES["steps-file"].xml, "the flow is kept as its file, in its turn");
  await page.close();
});

test("a full store costs the oldest flows their files and keeps the conversation", async () => {
  // A store that refuses, as a browser's does, above a size where two flows fit and a third
  // does not. A flow's event is what its turn keeps.
  const one = JSON.stringify(PICTURES["steps-file"]).length;
  const limit = Math.round(2.5 * one) + 20000;
  const answer = (n) => [["diagram", { ...PICTURES["steps-file"], title: `Flow ${n}` }], ["text", { text: `Flow ${n}.` }]];
  const page = await talked([answer(1), answer(2), answer(3)], { init: [refuseAbove, limit] });
  await flowsDrawn(page, 3);
  const kept = await page.evaluate(() => JSON.parse(sessionStorage.getItem("chat")));
  assert.ok(kept, "the conversation is kept");
  assert.equal(kept.turns.length, 6, "every turn of it");
  const files = kept.turns.filter((t) => t.role === "assistant").map((t) => typeof t.diagrams[0].xml === "string");
  assert.deepEqual(files, [false, true, true], "the oldest flow gave up its file, the newer two keep theirs");
  const pictures = kept.turns.filter((t) => t.role === "assistant").map((t) => t.diagrams[0]);
  assert.ok(pictures.every((d) => typeof d.mermaid === "string"), "each keeps its source");
  assert.equal("elements" in pictures[0], false, "the one without a file keeps no elements either");
  assert.deepEqual(pictures[0].success, { ways: PICTURES["steps-file"].success.ways }, "nor its path's ids, and keeps its ways");
  assert.equal(await page.$$eval(".rbchat-assistant .rbchat-flow:not(.rbchat-flow-next)", (els) => els.length), 3, "on this page nothing changes its kind");
  // Drawn again on the next page: the oldest from its source, the two newer from their files.
  await page.reload();
  await flowsDrawn(page, 2);
  await page.waitForSelector(".rbchat-assistant .rbchat-diagram-box svg[aria-roledescription]");
  const kinds = await page.$$eval(".rbchat-assistant .rbchat-diagram", (figs) => figs.map((f) => (f.querySelector(".rbchat-flow") ? "file" : f.querySelector("svg[aria-roledescription]") ? "source" : "none")));
  assert.deepEqual(kinds, ["source", "file", "file"]);
  const marked = await page.$$eval(".rbchat-assistant .rbchat-diagram", (figs) => figs.map((f) => f.querySelectorAll(".rbchat-success").length));
  assert.deepEqual(marked.map((n) => n > 0), [false, true, true], "the path is drawn only where the file is");
  assert.equal(await page.$$eval(".rbchat-assistant .rbchat-diagram", (figs) => !!figs[0].querySelector(".rbchat-diagram-save")), false, "the oldest offers no file");
  await page.close();
});

test("a full store gives up a kept drawing before a flow's file", async () => {
  const flow = (n) => [["diagram", { ...PICTURES["steps-file"], title: `Flow ${n}` }], ["text", { text: `Flow ${n}.` }]];
  const page = await talked([[["diagram", PICTURES.schema], ["text", { text: "The meta-model." }]]], { init: [refuseAbove, 1e12] });
  await page.waitForSelector(".rbchat-diagram-box svg[aria-roledescription]");
  await page.waitForFunction(() => JSON.parse(sessionStorage.getItem("chat-pictures") || "[]").length === 1);
  // Room for the conversation with two flows' files, and for half the drawing beside them.
  const pictures = await storeSize(page, "chat-pictures"), chat = await storeSize(page, "chat"), one = JSON.stringify(PICTURES["steps-file"]).length;
  assert.ok(pictures > 12000, `the drawing is big enough for the test to tell: ${pictures}`);
  await page.evaluate((limit) => { window.rbLimit = limit; }, chat + 2 * (one + 3000) + Math.floor(pictures / 2));
  state.queue = [flow(2), flow(3)].map((events) => [...events, ["done", { model: null, spent: 1, dayLeft: 1 }]]);
  await askNext(page, 2);
  await askNext(page, 3);
  await flowsDrawn(page, 2);
  const kept = await page.evaluate(() => JSON.parse(sessionStorage.getItem("chat")));
  assert.equal(kept.turns.length, 6, "the conversation is kept");
  assert.deepEqual(kept.turns.filter((t) => t.role === "assistant").slice(1).map((t) => typeof t.diagrams[0].xml === "string"), [true, true], "both flows keep their files");
  assert.equal(await storeSize(page, "chat-pictures"), 0, "the drawing gave way");
  await page.close();
});

test("a store that stays full leaves the conversation its files, kept once there is room", async () => {
  // Too small for the conversation even with every file given up.
  const page = await talked([[["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]]], { init: [refuseAbove, 3000] });
  await flowsDrawn(page, 1);
  const before = await page.evaluate(() => JSON.parse(sessionStorage.getItem("chat") || "null"));
  assert.ok(!before || !before.turns.some((t) => t.role === "assistant"), "the answer could not be kept");
  // Room again: the next answer keeps the whole conversation, the flow's file with it.
  await page.evaluate(() => { window.rbLimit = 1e12; });
  state.queue = [[["text", { text: "Something else." }], ["done", { model: null, spent: 1, dayLeft: 1 }]]];
  await askNext(page, 2);
  const kept = await page.evaluate(() => JSON.parse(sessionStorage.getItem("chat")));
  assert.equal(kept.turns.length, 4);
  assert.equal(kept.turns[1].diagrams[0].xml, PICTURES["steps-file"].xml, "the file was not given up for a write that failed");
  await page.close();
});

// ─── A drag is no click, and the dialog takes touch ────────────────────────────────────────

test("in the column a drag that ends where it began opens nothing", async () => {
  const d = PICTURES["steps-file"];
  const pool = d.elements[0].element;
  const { page } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  // Down and up in the pool's own band, at its left edge, where no lane or step lies over it.
  const band = await page.$eval(`.rbchat-diagram .djs-element[data-element-id="${pool}"]`, (g) => {
    g.scrollIntoView({ block: "center" });
    const r = g.querySelector(".djs-visual rect").getBoundingClientRect();
    return { x: r.left + 6, top: r.top + 20, bottom: r.top + Math.min(r.height - 10, 100) };
  });
  assert.equal(await page.evaluate(([x, y]) => { const a = document.elementFromPoint(x, y)?.closest("a"); return a && a.getAttribute("href"); }, [band.x, band.top]), `/model/?stage=expanded#${d.elements[0].id}`, "the press lands on the pool's link");
  await page.mouse.move(band.x, band.top);
  await page.mouse.down();
  await page.mouse.move(band.x, band.bottom, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.equal(await page.$$eval("iframe.rbchat-graph-frame", (els) => els.length), 0, "a drag opens no graph");
  // A still press on the same link still follows it.
  await page.mouse.click(band.x, band.top);
  await page.waitForSelector("iframe.rbchat-graph-frame");
  await page.close();
});

// A finger's drag and a two-finger pinch, as a touch screen sends them.
async function touchDrag(cdp, from, to) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from.x, y: from.y }] });
  for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + (to.x - from.x) * i / 8, y: from.y + (to.y - from.y) * i / 8 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
async function touchPinch(cdp, c) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: c.x - 20, y: c.y, id: 1 }, { x: c.x + 20, y: c.y, id: 2 }] });
  for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: c.x - 20 - i * 10, y: c.y, id: 1 }, { x: c.x + 20 + i * 10, y: c.y, id: 2 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test("expanded on a touch screen, a flow pans with a finger and zooms with a pinch, and the column holds still", async () => {
  const { page } = await asked([["diagram", PICTURES["steps-file"]], ["text", { text: "Build a change." }]], { viewport: { width: 390, height: 844 }, touch: true });
  await flown(page);
  const cdp = await page.context().newCDPSession(page);
  // In the column a finger's drag leaves the drawing as it was.
  const col = await page.$eval(".rbchat-diagram .rbchat-flow", (f) => { f.scrollIntoView({ block: "center" }); const r = f.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const still = await viewOf(page, ".rbchat-diagram");
  await touchDrag(cdp, col, { x: col.x - 80, y: col.y });
  await page.waitForTimeout(200);
  assert.equal(await viewOf(page, ".rbchat-assistant .rbchat-diagram"), still, "a drag leaves the column's drawing as it was");
  // On a touch screen Expand is tapped.
  await page.tap(".rbchat-diagram .rbchat-diagram-full");
  await page.waitForSelector(`${DIALOG} .rbchat-flow:not(.rbchat-flow-next) a.bjs-powered-by`);
  const c = await page.$eval(`${DIALOG} .rbchat-diagram-box`, (b) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const fit = await viewOf(page, DIALOG);
  await touchDrag(cdp, c, { x: c.x - 100, y: c.y - 60 });
  await page.waitForFunction(([root, was]) => document.querySelector(`${root} .djs-container svg .viewport`).getAttribute("transform") !== was, [DIALOG, fit]);
  const dragged = await viewOf(page, DIALOG);
  assert.ok(Math.abs(scaleOf(dragged) - scaleOf(fit)) < 1e-6, `a finger moves it at the same scale: ${fit} → ${dragged}`);
  await touchPinch(cdp, c);
  await page.waitForFunction(([root, was]) => document.querySelector(`${root} .djs-container svg .viewport`).getAttribute("transform") !== was, [DIALOG, dragged]);
  assert.ok(scaleOf(await viewOf(page, DIALOG)) > scaleOf(dragged), "a pinch out enlarges it");
  assert.equal(await viewOf(page, ".rbchat-assistant .rbchat-diagram"), still, "and the column's drawing is still as it was");
  assert.equal(await page.$$eval("iframe.rbchat-graph-frame", (els) => els.length), 0, "no gesture opened the graph");
  // Last, since there a pinch is the browser's to zoom the page with: the column's drawing holds.
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("dialog.rbmodal[open]"));
  await touchPinch(cdp, col);
  await page.waitForTimeout(200);
  assert.equal(await viewOf(page, ".rbchat-assistant .rbchat-diagram"), still, "a pinch leaves the column's drawing as it was");
  await page.close();
});

test("a press let go outside a flow does not swallow the next Enter on its link", async () => {
  const d = PICTURES["steps-file"];
  const step = d.elements.find((e) => d.xml.includes(`<task id="${e.element}"`));
  const { page } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  // Pressed on a step in the column, let go outside the picture's box, on the answer's text.
  const on = await page.$eval(`.rbchat-diagram .djs-element[data-element-id="${step.element}"]`, (g) => { g.scrollIntoView({ block: "center" }); const r = g.querySelector(".djs-visual rect").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const off = await page.$eval(".rbchat-assistant .rbchat-body", (b) => { const r = b.getBoundingClientRect(); return { x: r.left + 10, y: r.top + r.height / 2 }; });
  await page.mouse.move(on.x, on.y);
  await page.mouse.down();
  await page.mouse.move(off.x, off.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  assert.equal(await page.$$eval("iframe.rbchat-graph-frame", (els) => els.length), 0, "the press opened nothing");
  // Enter on the step's link, focused, follows it.
  await page.$eval(`.rbchat-diagram .djs-element[data-element-id="${step.element}"]`, (g) => g.closest("a").focus());
  await page.keyboard.press("Enter");
  await page.waitForSelector("iframe.rbchat-graph-frame");
  assert.match(await page.$eval("iframe.rbchat-graph-frame", (f) => f.getAttribute("src")), new RegExp(`#${step.id}$`));
  await page.close();
});

// ─── The cursor ────────────────────────────────────────────────────────────────────────────

// The cursor the page shows over a few places of the drawing in `root`, and the link there if
// any: a step's centre, a gateway's, the name strip of a seat's lane and of the pool, the ground
// of each away from its name and from anything drawn on it, and the canvas's own ground.
const cursors = (page, root, d) => page.$eval(root, (r, { step, gate, seatLane, pool }) => {
  const flow = r.querySelector(".rbchat-flow:not(.rbchat-flow-next)");
  const g = (id) => flow.querySelector(`.djs-element[data-element-id="${id}"]`);
  const read = (x, y) => { const e = document.elementFromPoint(x, y); const a = e && e.closest("a"); return e ? getComputedStyle(e).cursor + (a ? " " + a.getAttribute("href").split("#")[1] : "") : null; };
  const centre = (id) => { const b = g(id).getBoundingClientRect(); return read(b.left + b.width / 2, b.top + b.height / 2); };
  const rect = (id) => g(id).querySelector(".djs-visual rect").getBoundingClientRect();
  // The middle of the strip that holds the shape's name, as the library measures it: 30 units.
  const strip = (id) => { const b = rect(id), k = b.width / Number(g(id).querySelector(".djs-visual rect").getAttribute("width")); return read(b.left + 15 * k, b.top + b.height / 2); };
  // A point of the shape, past its name strip, where nothing drawn on it lies over its ground.
  const ground = (id) => {
    const b = rect(id), k = b.width / Number(g(id).querySelector(".djs-visual rect").getAttribute("width"));
    for (let x = b.left + 40 * k; x < b.right - 4; x += 6) for (const y of [b.top + b.height / 2, b.top + 8, b.bottom - 8]) {
      const e = document.elementFromPoint(x, y);
      if (e && e.closest(".rbchat-flow") === flow && (e.localName === "svg" || e.closest(".djs-element") === g(id))) return read(x, y);
    }
    return "no ground found";
  };
  const svg = flow.querySelector(".djs-container > svg").getBoundingClientRect();
  return { step: centre(step), gateway: centre(gate), seatStrip: strip(seatLane), seatGround: ground(seatLane), poolStrip: strip(pool), poolGround: ground(pool), canvas: read(svg.left + 3, svg.top + 3) };
}, {
  step: d.elements.find((e) => d.xml.includes(`<task id="${e.element}"`)).element,
  gate: gateways(d.xml)[0],
  seatLane: d.elements.find((e) => e.element.startsWith("Lane_")).element,
  pool: d.elements[0].element,
});

test("a hand stands only over a link of a flow, in the column and in the dialog", async () => {
  const d = PICTURES["steps-file"];
  const id = (e) => e.id;
  const step = d.elements.find((e) => d.xml.includes(`<task id="${e.element}"`)), seat = d.elements.find((e) => e.element.startsWith("Lane_")), pool = d.elements[0];
  const want = (ground) => ({ step: `pointer ${id(step)}`, gateway: "default", seatStrip: `pointer ${id(seat)}`, seatGround: ground, poolStrip: `pointer ${id(pool)}`, poolGround: ground, canvas: "default" });
  const { page } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(page);
  await page.$eval(".rbchat-diagram .rbchat-flow", (f) => f.scrollIntoView({ block: "center" }));
  assert.deepEqual(await cursors(page, ".rbchat-assistant .rbchat-diagram", d), want("default"), "in the column");
  // A click on a seat's lane away from its name opens nothing; on its name, the seat.
  const lane = await page.$eval(`.rbchat-diagram .djs-element[data-element-id="${seat.element}"] .djs-visual rect`, (r) => { const b = r.getBoundingClientRect(), k = b.width / Number(r.getAttribute("width")); return { strip: { x: b.left + 15 * k, y: b.top + b.height / 2 }, right: { x: b.right - 6, y: b.top + 6 } }; });
  await page.mouse.click(lane.right.x, lane.right.y);
  await page.waitForTimeout(300);
  assert.equal(await page.$$eval("iframe.rbchat-graph-frame", (els) => els.length), 0, "the lane's ground is no link");
  await page.mouse.click(lane.strip.x, lane.strip.y);
  await page.waitForSelector("iframe.rbchat-graph-frame");
  assert.match(await page.$eval("iframe.rbchat-graph-frame", (f) => f.getAttribute("src")), new RegExp(`#${seat.id}$`), "the lane's name opens the seat");
  await page.close();
  const { page: big } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 } });
  await flown(big);
  await expanded(big);
  assert.deepEqual(await cursors(big, DIALOG, d), want("default"), "in the dialog");
  // While a drag pans it, the arrow stays.
  const c = await big.$eval(`${DIALOG} .djs-container > svg`, (svg) => { const b = svg.getBoundingClientRect(); return { x: b.left + 3, y: b.top + 3 }; });
  const before = await viewOf(big, DIALOG);
  await big.mouse.move(c.x, c.y);
  await big.mouse.down();
  await big.mouse.move(c.x + 60, c.y + 40, { steps: 6 });
  const during = await big.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [c.x + 60, c.y + 40]);
  await big.mouse.up();
  assert.equal(during, "default", "a drag shows the arrow");
  assert.notEqual(await viewOf(big, DIALOG), before, "and still pans");
  await big.close();
});

// The library's logo is a link to the library's notice: a hand over it, and a press opens the
// notice where the visitor can reach it, over the column and over the dialog, which leaves the
// rest of the page inert. The notice's own link opens bpmn.io, its backdrop closes it and leaves
// the dialog open, and the logo opens it again. Read at the logo's middle, which is its svg.
const logoPoint = (page, root) => page.$eval(root, (r) => {
  const a = r.querySelector(".rbchat-flow:not(.rbchat-flow-next) a.bjs-powered-by");
  a.scrollIntoView({ block: "center" });
  const b = a.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, hit = document.elementFromPoint(x, y);
  return { x, y, inLogo: a.contains(hit), cursor: getComputedStyle(hit).cursor };
});
// Whether the notice is open and on top: what lies under the middle of its box is the notice.
const noticeOnTop = (page) => page.evaluate(() => {
  const n = document.querySelector(".bjs-powered-by-lightbox .notice");
  if (!n) return false;
  const b = n.getBoundingClientRect();
  return n.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
});
test("the logo shows a hand and opens the library's notice, in the column and in the dialog", async () => {
  const d = PICTURES["steps-file"];
  for (const theme of ["dark", "light"]) {
    const { page } = await asked([["diagram", d], ["text", { text: "Build a change." }]], { viewport: { width: 1280, height: 900 }, theme });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await flown(page);
    const column = await logoPoint(page, ".rbchat-assistant .rbchat-diagram");
    assert.deepEqual([column.inLogo, column.cursor], [true, "pointer"], `${theme}: a hand over the logo in the column`);
    await page.mouse.click(column.x, column.y);
    assert.ok(await noticeOnTop(page), `${theme}: the notice opens over the column`);
    await page.mouse.click(10, 10);
    assert.equal(await page.$$eval(".bjs-powered-by-lightbox", (els) => els.length), 0, `${theme}: its backdrop closes it`);
    await expanded(page);
    const dialog = await logoPoint(page, DIALOG);
    assert.deepEqual([dialog.inLogo, dialog.cursor], [true, "pointer"], `${theme}: a hand over the logo in the dialog`);
    await page.mouse.click(dialog.x, dialog.y);
    assert.ok(await noticeOnTop(page), `${theme}: the notice opens over the dialog`);
    assert.equal(await page.$eval(".bjs-powered-by-lightbox .notice", (n) => getComputedStyle(n).color), "rgb(22, 24, 29)", `${theme}: its words in the light theme's ink`);
    await page.context().route(/^https:\/\/bpmn\.io\//, (r) => r.fulfill({ body: "bpmn.io" }));
    const opened = page.context().waitForEvent("page");
    await page.click(".bjs-powered-by-lightbox .notice span a");
    const tab = await opened;
    assert.equal(tab.url(), "https://bpmn.io/", `${theme}: the notice's link opens bpmn.io`);
    await tab.close();
    await page.mouse.click(10, 10);
    assert.equal(await page.$$eval(".bjs-powered-by-lightbox", (els) => els.length), 0, `${theme}: its backdrop closes it in the dialog`);
    assert.equal(await page.$$eval("dialog.rbmodal[open]", (els) => els.length), 1, `${theme}: and the dialog stays open`);
    await page.mouse.click(dialog.x, dialog.y);
    assert.ok(await noticeOnTop(page), `${theme}: the logo opens it again`);
    assert.deepEqual(errors, [], `${theme}: no error on the page`);
    await page.close();
  }
});

test("a Mermaid picture shows a hand only over a link, in the column and in the dialog", async () => {
  const p = PICTURES.process, n = p.nodes[0];
  const { page } = await asked([["diagram", p], ["text", { text: "Delivery runs in three phases." }]], { viewport: { width: 1280, height: 900 } });
  await page.waitForSelector(".rbchat-diagram-box svg a");
  // The cursor at a node's centre and at the picture's own ground, its svg's corner.
  const read = (root) => page.$eval(root, (box, title) => {
    const svg = box.querySelector("svg"), a = svg.querySelector(`a[aria-label="${title}"]`);
    a.scrollIntoView({ block: "center" });
    const at = (x, y) => { const e = document.elementFromPoint(x, y); return e ? getComputedStyle(e).cursor : null; };
    const r = a.getBoundingClientRect(), s = svg.getBoundingClientRect();
    return { node: at(r.left + r.width / 2, r.top + r.height / 2), ground: at(s.left + 2, s.top + 2) };
  }, n.title);
  const column = await read(".rbchat-assistant .rbchat-diagram-box");
  assert.equal(column.node, "pointer", "a node is a link");
  assert.ok(!["pointer", "grab", "grabbing"].includes(column.ground), `no hand on the column's ground: ${column.ground}`);
  await page.click(".rbchat-diagram .rbchat-diagram-full");
  await page.waitForSelector("dialog.rbmodal[open] .rbchat-diagram-box.rbchat-zoom svg a");
  assert.deepEqual(await read("dialog.rbmodal[open] .rbchat-diagram-box"), { node: "pointer", ground: "default" }, "in the dialog");
  // While a drag pans it, the arrow stays, and the picture moves.
  const c = await page.$eval("dialog.rbmodal[open] .rbchat-diagram-box", (b) => { const r = b.getBoundingClientRect(); return { x: r.left + 6, y: r.top + 6 }; });
  const before = await page.$eval("dialog.rbmodal[open] .rbchat-diagram-box svg", (svg) => svg.style.transform);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 60, c.y + 40, { steps: 6 });
  const during = await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [c.x + 60, c.y + 40]);
  await page.mouse.up();
  assert.equal(during, "default", "a drag shows the arrow");
  assert.notEqual(await page.$eval("dialog.rbmodal[open] .rbchat-diagram-box svg", (svg) => svg.style.transform), before, "and still pans");
  // The zoom keys still work.
  const panned = await page.$eval("dialog.rbmodal[open] .rbchat-diagram-box svg", (svg) => svg.style.transform);
  await page.keyboard.press("+");
  assert.notEqual(await page.$eval("dialog.rbmodal[open] .rbchat-diagram-box svg", (svg) => svg.style.transform), panned, "+ zooms");
  await page.close();
});
