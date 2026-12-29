// Checks the built wine page (public/cellar/wines/index.html) does not publish
// market values or Gift tags. Build first: `hugo --minify && npm test`.
// SITE_DIR=<dir> points at another build output (default: public).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = resolve(ROOT, process.env.SITE_DIR || "public");
const PAGE = readFileSync(resolve(SITE, "cellar/wines/index.html"), "utf8");

test("built cellar page omits market_usd", () => {
  assert.ok(!PAGE.includes("market_usd"), "market_usd appears in the built cellar page");
});

test("built cellar page omits Gift tags", () => {
  assert.ok(!/gift/i.test(PAGE), "Gift appears in the built cellar page");
});
