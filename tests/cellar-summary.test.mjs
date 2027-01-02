import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = resolve(ROOT, process.env.SITE_DIR || "public");

test("cellar landing loads its count from the wine page", async () => {
  const landing = readFileSync(resolve(SITE, "cellar/index.html"), "utf8").replace(/<script[^>]*>[\s\S]*?<\/script>/g, "");
  const wine = readFileSync(resolve(SITE, "cellar/wines/index.html"), "utf8");
  const data = JSON.parse(readFileSync(resolve(ROOT, "data/cellar.json"), "utf8"));
  const dom = new JSDOM(landing, { url: "https://www.andrewsail.com/cellar/", runScripts: "outside-only" });
  const target = dom.window.document.querySelector("[data-cellar-summary]");
  assert.ok(target);
  assert.equal(target.textContent, "");
  dom.window.fetch = async (url) => {
    assert.equal(url, "/cellar/wines/");
    return { ok: true, text: async () => wine };
  };
  dom.window.eval(readFileSync(resolve(SITE, "js/cellar-summary.js"), "utf8"));
  await new Promise((r) => setTimeout(r, 20));
  const bottles = data.reduce((sum, w) => sum + Math.trunc(Number(w.qty) || 0), 0);
  assert.equal(target.textContent, data.length + " labels · " + bottles + " bottles");
  dom.window.close();
});
