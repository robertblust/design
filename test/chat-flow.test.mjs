// The viewer the chat group ships for a flow's file, in Chromium, under the content policy the
// sites serve. Before the widget leans on it, this is the check that the vendored library, as
// it ships, opens a file on such a page: nothing it does is refused by the policy and nothing
// it asks for leaves the page's origin. The page is the smallest that carries it, the two
// stylesheets linked and the script loaded from beside the page, as a site serves them. The
// page's own box is sized from a stylesheet beside it, not a style attribute, so a refusal the
// policy reports here is the viewer's and never the page's.
//
// test/fixtures/flows/ holds two of the kept files of the meta-model's example at its release
// v0.102.0, copied byte for byte from its verify/fixtures/flows/.
//
// Then the widget drawing with it: a page carrying chat.js, served with a chat endpoint that
// answers from a script, as test/chat-diagram.test.mjs serves it. Its pictures are the MCP
// server's own answers at its release v0.79.0, the `steps` shape over the meta-model's example
// at v0.102.0, which that release pins: `steps-file` is Build a change asked for with its file,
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
const state = { events: [], viewer: true };
const sse = (events) => events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join("");
let server, base, browser;
// What the page's content policy refused; the page runs under the one `design sync` writes.
let refused;
afterEach(() => { assert.deepEqual(refused.splice(0), []); });

before(async () => {
  server = http.createServer((req, res) => {
    const url = req.url.split("?")[0];
    if (req.method === "POST" && url === "/chat") { res.writeHead(200, { "content-type": "text/event-stream" }); res.end(sse(state.events)); return; }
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
    if (!hit) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": hit[0] }); res.end(hit[1]);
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
async function asked(events, { viewer = true, viewport, theme = "dark" } = {}) {
  state.events = [...events, ["done", { model: null, spent: 1, dayLeft: 1 }]];
  state.viewer = viewer;
  const page = await browser.newPage(viewport ? { viewport } : {});
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto(base + "/widget");
  await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
  await page.click(".rbchat-open");
  await page.fill(".rbchat-form textarea", "show me");
  await page.press(".rbchat-form textarea", "Enter");
  await page.waitForSelector(".rbchat-assistant[aria-live]");
  return { page, requests };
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
  const step = d.elements.find((e) => e.element.startsWith("Step_") && d.xml.includes(`<task id="${e.element}"`)).element;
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
// what is behind it at its center and its four corners, and its contrast against that.
const logoAt = (page) => page.$eval(".rbchat-diagram", (fig) => {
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
