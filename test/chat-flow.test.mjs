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
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { withPolicy } from "../lib/csp.mjs";
import { watchPolicy } from "./fixtures/policy.mjs";

const PKG = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const asset = (f) => fs.readFileSync(path.join(PKG, "assets", f));
const FLOW = fs.readFileSync(path.join(PKG, "test", "fixtures", "flows", "build-a-change.bpmn"), "utf8");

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

let server, base, browser;
// What the page's content policy refused; the page runs under the one `design sync` writes.
let refused;
afterEach(() => { assert.deepEqual(refused.splice(0), []); });

before(async () => {
  server = http.createServer((req, res) => {
    const url = req.url.split("?")[0];
    const files = {
      "/": ["text/html", withPolicy(PAGE)],
      "/strict": ["text/html", STRICT],
      "/page.css": ["text/css", ".flow{width:900px;height:600px}"],
      "/flow-viewer.min.js": ["text/javascript", asset("flow-viewer.min.js")],
      "/flow-viewer.css": ["text/css", asset("flow-viewer.css")],
      "/flow-viewer-diagram.css": ["text/css", asset("flow-viewer-diagram.css")],
    };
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
