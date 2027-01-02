// Drives the built wine page (public/cellar/wines/index.html + public/js/cellar.js)
// in jsdom and checks every filter, search and sort control against
// data/cellar.json. Build first: `hugo --minify && npm test`.
// SITE_DIR=<dir> points at another build output (default: public).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = resolve(ROOT, process.env.SITE_DIR || "public");
const PAGE = readFileSync(resolve(SITE, "cellar/wines/index.html"), "utf8");
const SCRIPT = readFileSync(resolve(SITE, "js/cellar.js"), "utf8");
const DATA = JSON.parse(readFileSync(resolve(ROOT, "data/cellar.json"), "utf8"));
// Pin the clock so drink-window results do not drift with the calendar.
const NOW = new Date("2026-11-30T12:00:00-05:00");
const YEAR = NOW.getFullYear();

// ---- Independent oracle built from data/cellar.json ----------------------
const qty = (b) => (Number(b.qty) > 0 ? Number(b.qty) : 1);
const special = (b) => String(b.special || "").trim().toLowerCase();
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const key = (b) => [b.producer, b.wine_name, b.vintage, b.size].join("|");
function windowStatus(b) {
  const s = b.drink_start, e = b.drink_end;
  if (e != null && YEAR > e) return "past";
  if (s != null && YEAR < s) return "hold";
  if (s != null || e != null) return "drink";
  return special(b) === "hold" || b.ready_now === "not_yet" ? "hold" : "drink";
}
const STATUS = {
  all: () => true,
  ready: (b) => windowStatus(b) === "drink" && !["vault", "hold"].includes(special(b)),
  hold: (b) => windowStatus(b) === "hold" || special(b) === "hold",
  vault: (b) => special(b) === "vault",
  drink_soon: (b) => special(b) === "drink_soon",
  sentimental: (b) => special(b) === "sentimental",
};
const STATUS_LABEL = { all: "All", ready: "Ready now", hold: "Hold", vault: "Vault", drink_soon: "Drink soon", sentimental: "Sentimental" };
const TYPE_LABEL = { red: "Red", white: "White", rose: "Rosé", sparkling: "Sparkling", dessert: "Dessert" };
function grapes(b) {
  const out = [];
  for (let g of String(b.grapes || "").split(",")) {
    g = g.split("/")[0].trim();
    if (!g || /blends?$/i.test(g) && /^((bordeaux )?(red|white|ros[eé]) )?(field )?blends?$/i.test(g)) continue;
    g = g.replace(/\s+(field\s+)?blends?$/i, "").trim();
    if (g && !out.includes(g)) out.push(g);
  }
  return out;
}

// ---- Page driver ----------------------------------------------------------
function open(data = DATA, { storage = {} } = {}) {
  const html = PAGE
    .replace(/<script>window\.CELLAR=[\s\S]*?<\/script>/, "<script>window.CELLAR=" + JSON.stringify(data) + "</script>")
    .replace(/<script src=[^>]*><\/script>/g, "");
  assert.notEqual(html, PAGE, "page layout changed: could not find the CELLAR data script");
  const dom = new JSDOM(html, {
    url: "https://www.andrewsail.com/cellar/wines/",
    runScripts: "dangerously",
    beforeParse(w) {
      const Real = w.Date;
      w.Date = class extends Real {
        constructor(...a) { super(...(a.length ? a : [NOW.getTime()])); }
        static now() { return NOW.getTime(); }
      };
      for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
    },
  });
  dom.window.eval(readFileSync(resolve(SITE, "js/collection.js"), "utf8"));
  dom.window.eval(SCRIPT);
  const doc = dom.window.document;
  const $ = (s) => doc.querySelector(s);
  const groups = () => [...doc.querySelectorAll("#cellar-chips .map-chip-group, #cellar-quick .map-chip-group")];
  const group = (label) => groups().find((g) => g.querySelector(".map-chip-group__label").textContent === label);
  const labelOf = (b) => [...b.childNodes].filter((n) => !(n.nodeType === 1 && n.classList.contains("col-chip-count"))).map((n) => n.textContent).join("").trim();
  const chips = (label) => {
    if (label === "Grape") {
      return [...doc.querySelectorAll("#cellar-grape option")].filter((o) => o.value !== "all").map((o) => {
        const selected = doc.querySelector("#cellar-grape").value === o.value;
        return {
          value: o.value,
          textContent: o.value,
          classList: { contains: (c) => c === "is-on" && selected },
          click: () => {
            const select = doc.querySelector("#cellar-grape");
            select.value = select.value === o.value ? "all" : o.value;
            select.dispatchEvent(new dom.window.Event("change"));
          },
        };
      });
    }
    return [...group(label).querySelectorAll("button")].map((b) => ({
      element: b,
      get textContent() { return labelOf(b); },
      classList: b.classList,
      click: () => b.click(),
    }));
  };
  const chip = (label, text) => {
    const c = chips(label).find((b) => b.textContent === text);
    assert.ok(c, "chip missing from " + label + ": " + text);
    return c;
  };
  const shownData = dom.window.CELLAR;
  const rows = () => [...doc.querySelectorAll("#cellar-grid .cellar-row")].map((r) => shownData[Number(r.dataset.id)]);
  const page = {
    dom, doc, $, chips, chip, rows,
    click: (label, text) => chip(label, text).click(),
    search(q) { const el = $("#cellar-filter"); el.value = q; el.dispatchEvent(new dom.window.Event("input")); },
    sort(v) { const el = $("#cellar-sort"); el.value = v; el.dispatchEvent(new dom.window.Event("change")); },
    count: () => $("#cellar-count").textContent,
    headings: () => [...doc.querySelectorAll("#cellar-grid .cellar-section__country")].map((h) => h.firstChild.textContent),
  };
  return page;
}
const sameSet = (got, want, msg) =>
  assert.deepEqual(got.map(key).sort(), want.map(key).sort(), msg);
const label = (n, total, bottles) => `${n} of ${total} labels · ${bottles} bottle${bottles === 1 ? "" : "s"}`;
function expectShown(p, want, msg) {
  sameSet(p.rows(), want, msg);
  if (want.length) assert.equal(p.count(), label(want.length, DATA.length, want.reduce((s, b) => s + qty(b), 0)), msg + " (count)");
}

// ---- Tests ----------------------------------------------------------------
test("initial render lists every label with the full count", () => {
  const p = open();
  sameSet(p.rows(), DATA);
  assert.equal(p.count(), `${DATA.length} labels · ${DATA.reduce((s, b) => s + qty(b), 0)} bottles`);
  assert.ok(p.$("#cellar-chips").hidden, "filters start collapsed");
  assert.ok(p.chip("The rack", "All").classList.contains("is-on"));
});

test("each status chip shown filters to the matching bottles, and none is a dead end", () => {
  const p = open();
  const shown = p.chips("The rack").map((c) => c.textContent);
  for (const [id, text] of Object.entries(STATUS_LABEL)) {
    const want = DATA.filter(STATUS[id]);
    if (id !== "all" && !want.length) {
      assert.ok(!shown.includes(text), `"${text}" matches no bottle but is still offered`);
      continue;
    }
    assert.ok(shown.includes(text), `"${text}" should be offered (${want.length} labels)`);
    if (id === "all") continue;
    p.click("The rack", text);
    assert.ok(want.length > 0);
    expectShown(p, want, `status ${text}`);
    assert.ok(p.chip("The rack", text).classList.contains("is-on"), `${text} lit`);
    assert.ok(!p.chip("The rack", "All").classList.contains("is-on"), "All unlit");
    p.click("The rack", text); // toggles back off
    sameSet(p.rows(), DATA, `${text} toggled off`);
  }
});

test("Ready now and Hold agree with the badge on each row", () => {
  const p = open();
  p.click("The rack", "Ready now");
  const ready = [...p.doc.querySelectorAll(".cellar-row__status")].map((s) => s.textContent);
  assert.ok(ready.length && ready.every((t) => t === "Ready now"), "Ready now rows all say Drink");
  p.click("The rack", "Hold");
  const hold = [...p.doc.querySelectorAll(".cellar-row__status")].map((s) => s.textContent);
  assert.ok(hold.length && hold.every((t) => t === "Hold"), "Hold rows all say Hold");
});

test("hand-tagged status chips appear and work when the data carries them", () => {
  const tagged = DATA.slice(0, 12).map((b, i) => ({
    ...b,
    drink_start: i % 2 ? b.drink_start : null,
    drink_end: i % 2 ? b.drink_end : null,
    ready_now: i % 3 ? "yes" : "not_yet",
    special: ["vault", "hold", "drink_soon", "sentimental", "", "domaine"][i % 6],
  }));
  const p = open(tagged);
  assert.deepEqual(p.chips("The rack").map((c) => c.textContent), Object.values(STATUS_LABEL));
  for (const [id, text] of Object.entries(STATUS_LABEL)) {
    if (id === "all") continue;
    p.click("The rack", text);
    sameSet(p.rows(), tagged.filter(STATUS[id]), `tagged ${text}`);
    p.click("The rack", text);
  }
});

test("each type chip filters by wine type", () => {
  const p = open();
  assert.deepEqual(p.chips("Type").map((c) => c.textContent), Object.values(TYPE_LABEL));
  for (const [id, text] of Object.entries(TYPE_LABEL)) {
    p.click("Type", text);
    const want = DATA.filter((b) => String(b.wine_type).toLowerCase() === id);
    if (want.length) expectShown(p, want, `type ${text}`);
    else assert.equal(p.$("#cellar-grid .col-empty p").textContent, "No wines match your search and filters.");
    p.click("Type", text);
  }
});

test("each country chip filters by country", () => {
  const p = open();
  const want = [...new Set(DATA.map((b) => b.country))].sort((a, b) => a.localeCompare(b));
  assert.deepEqual(p.chips("Country").map((c) => c.textContent), want);
  for (const c of want) {
    p.click("Country", c);
    expectShown(p, DATA.filter((b) => b.country === c), `country ${c}`);
    p.click("Country", c);
  }
});

test("grape chips are single grapes and match every bottle containing that grape", () => {
  const p = open();
  const want = [...new Set(DATA.flatMap(grapes))].sort((a, b) => a.localeCompare(b));
  const got = p.chips("Grape").map((c) => c.textContent);
  for (const g of got) {
    assert.ok(!g.includes(","), `grape chip "${g}" is a whole blend list`);
    assert.ok(!/^(red|white)$/i.test(g) && !/blend/i.test(g), `grape chip "${g}" is a generic label`);
  }
  assert.deepEqual(got, want);
  for (const g of want) {
    p.click("Grape", g);
    expectShown(p, DATA.filter((b) => grapes(b).includes(g)), `grape ${g}`);
    p.click("Grape", g);
  }
});

test("status x type combinations intersect", () => {
  const p = open();
  const offered = p.chips("The rack").map((c) => c.textContent);
  for (const [sid, stext] of Object.entries(STATUS_LABEL)) {
    if (sid === "all" || !offered.includes(stext)) continue;
    for (const [tid, ttext] of Object.entries(TYPE_LABEL)) {
      p.click("The rack", stext);
      p.click("Type", ttext);
      const want = DATA.filter((b) => STATUS[sid](b) && b.wine_type === tid);
      if (want.length) expectShown(p, want, `${stext} + ${ttext}`);
      else {
        assert.equal(p.$("#cellar-grid .col-empty p").textContent, "No wines match your search and filters.", `${stext} + ${ttext} empty state`);
        assert.equal(p.count(), label(0, DATA.length, 0));
      }
      p.click("The rack", "All");
    }
  }
});

test("status + country + grape + search combine, and All resets the chips", () => {
  const p = open();
  p.click("The rack", "Ready now");
  p.click("Country", "France");
  expectShown(p, DATA.filter((b) => STATUS.ready(b) && b.country === "France"), "ready+France");
  p.click("Grape", "Pinot Noir");
  expectShown(p, DATA.filter((b) => STATUS.ready(b) && b.country === "France" && grapes(b).includes("Pinot Noir")), "ready+France+Pinot");
  p.click("Grape", "Pinot Noir");
  p.search("bourgogne");
  expectShown(p, DATA.filter((b) => STATUS.ready(b) && b.country === "France" && fold(Object.values(b).join(" ")).includes("bourgogne")), "ready+France+search");
  assert.equal(p.$("#cellar-filters-toggle").textContent, "Filters · 2");
  p.click("The rack", "All");
  assert.equal(p.$("#cellar-filters-toggle").textContent, "Filters");
  assert.ok(p.chip("The rack", "All").classList.contains("is-on"));
  // All clears the chips; the search box is a separate control and stays.
  assert.equal(p.$("#cellar-filter").value, "bourgogne");
  p.search("");
  sameSet(p.rows(), DATA, "everything back");
  assert.match(p.count(), /^\d+ labels · \d+ bottles$/);
});

test("search is case-, accent- and whitespace-insensitive and covers vintage and NV", () => {
  const p = open();
  const hay = (b) => fold([b.vintage || "NV", b.producer, b.wine_name, b.wine_type, TYPE_LABEL[b.wine_type], b.grapes, b.country, b.region, b.subregion, b.story, b.special].join(" "));
  for (const q of ["RIDGE", "  barolo ", "chateau", "Château", "rose", "mourvedre", "2021", "nv", "santorini"]) {
    p.search(q);
    const want = DATA.filter((b) => hay(b).includes(fold(q.trim())));
    assert.ok(want.length, `oracle has hits for "${q}"`);
    expectShown(p, want, `search "${q}"`);
  }
  p.search("zzzz-no-such-wine");
  assert.equal(p.$("#cellar-grid .col-empty p").textContent, "No wines match your search and filters.");
  assert.equal(p.count(), label(0, DATA.length, 0));
});

test("sort options order sections and persist; sorting keeps the filtered set", () => {
  const p = open();
  assert.equal(p.$("#cellar-sort").value, "region");
  assert.equal(p.headings()[0], "France");
  p.sort("producer");
  const producers = [...new Set(DATA.map((b) => b.producer.trim()))].sort((a, b) => a.localeCompare(b));
  assert.deepEqual(p.headings(), producers);
  assert.equal(p.dom.window.localStorage.getItem("andrewsail-cellar-sort"), "producer");
  p.sort("grape");
  const prim = [...new Set(DATA.map((b) => grapes(b)[0] || b.grapes))].sort((a, b) => a.localeCompare(b));
  assert.deepEqual(p.headings(), prim);
  p.click("Type", "White");
  sameSet(p.rows(), DATA.filter((b) => b.wine_type === "white"), "white, sorted by grape");
  const q = open(DATA, { storage: { "andrewsail-cellar-sort": "producer" } });
  assert.equal(q.$("#cellar-sort").value, "producer");
  assert.deepEqual(q.headings(), producers);
});

test("filters toggle opens the chip panel and counts active filters", () => {
  const p = open();
  const t = p.$("#cellar-filters-toggle");
  t.click();
  assert.equal(p.$("#cellar-chips").hidden, false);
  assert.equal(t.getAttribute("aria-expanded"), "true");
  p.click("Type", "Red");
  p.click("Country", "Italy");
  assert.equal(t.textContent, "Filters · 2");
  assert.equal(p.$("#cellar-chips").hidden, false, "panel stays open while filtering");
  t.click();
  assert.equal(p.$("#cellar-chips").hidden, true);
  assert.ok(t.classList.contains("is-on"), "toggle stays highlighted with active filters");
});

test("rows expand to show details and collapse again", () => {
  const p = open();
  const row = p.doc.querySelector(".cellar-row");
  row.click();
  const opened = p.doc.querySelector(".cellar-item.is-open .cellar-row__meta");
  assert.ok(opened, "detail shown");
  assert.ok(!/, Red$|Blend/.test(opened.textContent), "meta has no generic blend label");
  p.doc.querySelector(".cellar-item.is-open .cellar-row").click();
  assert.equal(p.doc.querySelector(".cellar-item.is-open"), null);
});

test("empty results can be cleared and keyboard focus survives rerendering", () => {
  const p = open();
  const chip = p.doc.querySelector(".chip-ready");
  chip.focus();
  chip.click();
  assert.equal(p.doc.activeElement.dataset.focus, "wine-status-ready");
  const row = p.doc.querySelector(".cellar-row");
  const key = row.dataset.focus;
  row.focus();
  row.click();
  assert.equal(p.doc.activeElement.dataset.focus, key);
  p.search("zzzz-no-such-wine");
  p.doc.querySelector(".col-empty button").click();
  sameSet(p.rows(), DATA);
  assert.equal(p.$("#cellar-filter").value, "");
  assert.equal(p.doc.activeElement, p.$("#cellar-filter"));
});
