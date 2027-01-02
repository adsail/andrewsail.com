(function () {
  const raw = window.CELLAR;
  const bottles = (function (data) {
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.bottles)) return data.bottles;
    if (data && Array.isArray(data.wines)) return data.wines;
    if (data && typeof data === "object") {
      const vals = Object.values(data);
      if (vals.length && vals.every((v) => v && typeof v === "object" && ("producer" in v || "wine_name" in v))) {
        return vals;
      }
    }
    return [];
  })(raw);

  const gridEl = document.getElementById("cellar-grid");
  const chipsEl = document.getElementById("cellar-chips");
  const searchEl = document.getElementById("cellar-filter");
  const countEl = document.getElementById("cellar-count");
  const toggleEl = document.getElementById("cellar-filters-toggle");
  const sortEl = document.getElementById("cellar-sort");
  const quickEl = document.getElementById("cellar-quick");
  const activeEl = document.getElementById("cellar-active");
  const ui = window.AndrewSailCollection;

  const TYPE_LABELS = {
    red: "Red",
    white: "White",
    rose: "Rosé",
    sparkling: "Sparkling",
    dessert: "Dessert",
  };
  const STATUS_CHIPS = [
    { id: "all", label: "All" },
    { id: "ready", label: "Ready now" },
    { id: "hold", label: "Hold" },
    { id: "vault", label: "Vault" },
    { id: "drink_soon", label: "Drink soon" },
    { id: "sentimental", label: "Sentimental" },
  ];
  const TYPE_CHIPS = [
    { id: "red", label: "Red" },
    { id: "white", label: "White" },
    { id: "rose", label: "Rosé" },
    { id: "sparkling", label: "Sparkling" },
    { id: "dessert", label: "Dessert" },
  ];
  const SPECIAL_LABELS = {
    vault: "Vault",
    hold: "Hold",
    drink_soon: "Drink soon",
    sentimental: "Sentimental",
  };
  const COUNTRY_ORDER = [
    "France",
    "Italy",
    "Spain",
    "Portugal",
    "Germany",
    "Greece",
    "South Africa",
    "United Kingdom",
    "United States",
  ];

  // InVintory exports list every grape, comma-separated ("Merlot, Cabernet
  // Franc, Red Blend"), with synonyms after a slash ("Syrah/Shiraz"). Split
  // that into single grape names and drop generic blend labels.
  const GENERIC_GRAPE = /^(?:(?:bordeaux\s+)?(?:red|white|ros[eé])\s+)?(?:field\s+)?blends?$/i;

  function grapeListOf(grapes) {
    const out = [];
    String(grapes == null ? "" : grapes)
      .split(",")
      .forEach((part) => {
        let g = part.trim();
        const slash = g.indexOf("/");
        if (slash !== -1) g = g.slice(0, slash).trim();
        if (!g || GENERIC_GRAPE.test(g)) return;
        g = g.replace(/\s+(?:field\s+)?blends?$/i, "").trim();
        if (g && !out.includes(g)) out.push(g);
      });
    return out;
  }

  bottles.forEach((b, i) => {
    b.grapeList = grapeListOf(b.grapes);
    b.grapePrimary = b.grapeList[0] || "";
    b._id = i;
  });
  let openId = null;

  const COUNTRY_CHIPS = [...new Set(bottles.map((b) => String(b.country || "").trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const GRAPE_CHIPS = [...new Set(bottles.flatMap((b) => b.grapeList))]
    .sort((a, b) => a.localeCompare(b));

  let status = "all";
  let type = "all";
  let country = "all";
  let grape = "all";
  let query = "";
  let filtersOpen = false;
  let sortBy = "region";
  try {
    const saved = localStorage.getItem("andrewsail-cellar-sort");
    if (saved === "region" || saved === "producer" || saved === "grape") sortBy = saved;
  } catch (e) {}
  if (sortEl) sortEl.value = sortBy;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function qtyOf(b) {
    const n = Number(b.qty);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  function specialOf(b) {
    return String(b.special || "").trim().toLowerCase();
  }

  function typeOf(b) {
    return String(b.wine_type || "").trim().toLowerCase();
  }

  function countryOf(b) {
    return String(b.country || "").trim() || "Other";
  }

  function producerOf(b) {
    return String(b.producer || "").trim() || "Other";
  }

  function grapeOf(b) {
    return b.grapePrimary || String(b.grapes || "").trim() || "Other";
  }

  function regionOf(b) {
    return String(b.region || "").trim() || "Other";
  }

  function subregionOf(b) {
    return String(b.subregion || "").trim();
  }

  function vintageYear(b) {
    const n = Number(b.vintage);
    return Number.isFinite(n) ? n : 9999;
  }

  function countryRank(name) {
    const i = COUNTRY_ORDER.indexOf(name);
    return i === -1 ? COUNTRY_ORDER.length : i;
  }

  // Ready now and Hold follow the drink window, the same rule as the Drink /
  // Hold badge on each row. InVintory exports leave ready_now and special
  // blank, so those fields only refine the result when they are set.
  function matchesStatus(b, id) {
    if (id === "all") return true;
    const special = specialOf(b);
    const drink = drinkStatus(b).id;
    if (id === "ready") return drink === "drink" && special !== "vault" && special !== "hold";
    if (id === "hold") return drink === "hold" || special === "hold";
    if (id === "vault") return special === "vault";
    if (id === "drink_soon") return special === "drink_soon";
    if (id === "sentimental") return special === "sentimental";
    return true;
  }

  function fold(s) {
    return String(s == null ? "" : s)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function haystack(b) {
    return fold([
      b.vintage || "NV",
      b.producer,
      b.wine_name,
      b.wine_type,
      TYPE_LABELS[typeOf(b)] || b.wine_type,
      b.grapes,
      b.country,
      b.region,
      b.subregion,
      b.story,
      b.special,
      SPECIAL_LABELS[specialOf(b)] || "",
    ].join(" "));
  }

  function visibleBottles() {
    const q = fold(query.trim());
    return bottles
      .filter((b) => {
        if (!matchesStatus(b, status)) return false;
        if (type !== "all" && typeOf(b) !== type) return false;
        if (country !== "all" && String(b.country || "").trim() !== country) return false;
        if (grape !== "all" && !b.grapeList.includes(grape)) return false;
        if (q && !haystack(b).includes(q)) return false;
        return true;
      })
      ;
  }

  function yearOf(v) {
    if (v == null || v === "") return null; // Number(null) is 0, which read as "past"
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function drinkWindow(b) {
    const start = b.drink_start;
    const end = b.drink_end;
    if (start && end) return start + "–" + end;
    if (specialOf(b) === "hold" || b.ready_now === "not_yet") return "hold";
    if (b.ready_now === "yes") return "ready";
    return "";
  }

  const NOW_YEAR = new Date().getFullYear();
  const DRINK_STATUS = {
    drink: { id: "drink", label: "Ready now" },
    hold: { id: "hold", label: "Hold" },
    past: { id: "past", label: "Past" },
  };

  function drinkStatus(b) {
    const start = yearOf(b.drink_start);
    const end = yearOf(b.drink_end);
    if (end != null && NOW_YEAR > end) return DRINK_STATUS.past;
    if (start != null && NOW_YEAR < start) return DRINK_STATUS.hold;
    if (start != null || end != null) return DRINK_STATUS.drink;
    if (specialOf(b) === "hold" || b.ready_now === "not_yet") return DRINK_STATUS.hold;
    return DRINK_STATUS.drink;
  }

  function placeLine(b) {
    return subregionOf(b) || regionOf(b);
  }

  function renderChips() {
    chipsEl.innerHTML = "";
    quickEl.innerHTML = "";
    activeEl.innerHTML = "";
    const make = (parent, key, label, on, extra, click) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = label;
      btn.dataset.focus = "wine-" + key;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      if (extra) btn.classList.add(extra);
      if (on) btn.classList.add("is-on");
      btn.addEventListener("click", click);
      parent.appendChild(btn);
      return btn;
    };
    const group = (title, parent = chipsEl) => {
      const wrap = document.createElement("div");
      wrap.className = "map-chip-group";
      wrap.setAttribute("role", "group");
      wrap.setAttribute("aria-label", title);
      const lab = document.createElement("p");
      lab.className = "map-chip-group__label";
      lab.textContent = title;
      lab.hidden = parent === quickEl;
      const row = document.createElement("div");
      row.className = "map-chip-row";
      wrap.appendChild(lab);
      wrap.appendChild(row);
      parent.appendChild(wrap);
      return row;
    };
    const addCount = (btn, count) => {
      const c = document.createElement("span");
      c.className = "col-chip-count";
      c.textContent = String(count);
      btn.appendChild(document.createTextNode(" "));
      btn.appendChild(c);
    };

    const rack = group("The rack", quickEl);
    STATUS_CHIPS.filter((chip) => chip.id === "all" || chip.id === status || bottles.some((b) => matchesStatus(b, chip.id))).forEach((chip) => {
      const btn = make(rack, "status-" + chip.id, chip.label, chip.id === "all" ? status === "all" : status === chip.id, "chip-" + chip.id, () => {
        if (chip.id === "all") {
          status = "all";
          type = "all";
          country = "all";
          grape = "all";
        } else {
          status = status === chip.id ? "all" : chip.id;
        }
        render();
      });
      // Match the existing meaning of All: selected only when no chip filters apply.
      if (chip.id === "all") {
        const all = status === "all" && type === "all" && country === "all" && grape === "all";
        btn.classList.toggle("is-on", all);
        btn.setAttribute("aria-pressed", all ? "true" : "false");
      }
      addCount(btn, bottles.filter((b) =>
        matchesStatus(b, chip.id) &&
        (type === "all" || typeOf(b) === type) &&
        (country === "all" || String(b.country || "").trim() === country) &&
        (grape === "all" || b.grapeList.includes(grape)) &&
        (!query.trim() || haystack(b).includes(fold(query.trim())))
      ).length);
    });

    const types = group("Type");
    TYPE_CHIPS.forEach((chip) => {
      make(types, "type-" + chip.id, chip.label, type === chip.id, "chip-type-" + chip.id, () => {
        type = type === chip.id ? "all" : chip.id;
        render();
      });
    });

    const countries = group("Country");
    COUNTRY_CHIPS.forEach((name) => {
      make(countries, "country-" + name, name, country === name, null, () => {
        country = country === name ? "all" : name;
        render();
      });
    });

    const grapes = group("Grape");
    const label = document.createElement("label");
    label.className = "col-select-label";
    const sr = document.createElement("span");
    sr.className = "col-sr-only";
    sr.textContent = "Filter by grape";
    const select = document.createElement("select");
    select.id = "cellar-grape";
    select.className = "col-select";
    select.dataset.focus = "wine-grape";
    const first = document.createElement("option");
    first.value = "all";
    first.textContent = "All grapes (" + GRAPE_CHIPS.length + ")";
    select.appendChild(first);
    GRAPE_CHIPS.forEach((name) => {
      const option = document.createElement("option");
      option.value = name;
      const n = bottles.filter((b) => b.grapeList.includes(name)).length;
      option.textContent = name + " (" + n + ")";
      select.appendChild(option);
    });
    select.value = grape;
    select.addEventListener("change", () => {
      grape = select.value;
      render();
    });
    label.appendChild(sr);
    label.appendChild(select);
    grapes.appendChild(label);

    const done = document.createElement("div");
    done.className = "col-filter-done";
    const doneBtn = document.createElement("button");
    doneBtn.type = "button";
    doneBtn.className = "col-button";
    doneBtn.textContent = "Done";
    doneBtn.addEventListener("click", () => {
      filtersOpen = false;
      syncFiltersToggle();
      toggleEl.focus();
    });
    done.appendChild(doneBtn);
    chipsEl.appendChild(done);

    const active = [];
    if (type !== "all") active.push(["type", TYPE_LABELS[type] || type, () => { type = "all"; }]);
    if (country !== "all") active.push(["country", country, () => { country = "all"; }]);
    if (grape !== "all") active.push(["grape", grape, () => { grape = "all"; }]);
    activeEl.hidden = !active.length;
    active.forEach(([key, text, clear]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "col-active__chip";
      btn.dataset.focus = "wine-active-" + key;
      btn.textContent = text + " ×";
      btn.setAttribute("aria-label", "Remove filter: " + text);
      btn.addEventListener("click", () => {
        clear();
        render();
        toggleEl.focus({ preventScroll: true });
      });
      activeEl.appendChild(btn);
    });
  }

  function displayName(b) {
    const name = String(b.wine_name || "").trim();
    const producer = String(b.producer || "").trim();
    if (producer && fold(name.slice(0, producer.length)) === fold(producer)) {
      const rest = name.slice(producer.length);
      if (/^\s+\S/.test(rest)) return rest.trim();
    }
    return name;
  }

  function rowHtml(b) {
    const special = specialOf(b);
    const vintage = b.vintage ? esc(b.vintage) : "NV";
    const qty = qtyOf(b);
    const windowText = drinkWindow(b);
    const drink = drinkStatus(b);
    const place = placeLine(b);
    const showPlace = Boolean(place) && !(sortBy === "region" && !subregionOf(b));
    const open = openId === b._id;
    const typeLabel = TYPE_LABELS[typeOf(b)] || "";
    const meta = [typeLabel, b.grapeList.join(", ") || b.grapes || "", b.size || ""].filter(Boolean).join(" · ");
    let detail = "";
    if (open) {
      const bits = [];
      if (special && special !== "domaine" && SPECIAL_LABELS[special]) {
        bits.push('<span class="cellar-badge cellar-badge--' + esc(special) + '">' + esc(SPECIAL_LABELS[special]) + "</span>");
      }
      const location = [subregionOf(b), b.region || "", b.country || ""].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i).join(", ");
      detail =
        '<div class="cellar-row__detail" id="wine-detail-' + b._id + '">' +
        (bits.length ? '<div class="cellar-card__badges">' + bits.join("") + "</div>" : "") +
        (b.story ? '<p class="cellar-row__story">' + esc(b.story) + "</p>" : "") +
        '<p class="cellar-row__full">' + esc(String(b.wine_name || b.producer || "").trim()) + "</p>" +
        (location ? '<p class="cellar-row__meta">' + esc(location) + "</p>" : "") +
        (meta ? '<p class="cellar-row__meta">' + esc(meta) + "</p>" : "") +
        (windowText && b.drink_start && b.drink_end ? '<p class="cellar-row__meta">Drink window: ' + esc(windowText) + "</p>" : "") +
        "</div>";
    }
    return (
      '<div class="cellar-item col-card' +
      (open ? " is-open" : "") +
      (special === "vault" ? " is-vault" : "") +
      '">' +
      '<button type="button" class="cellar-row" data-id="' +
      b._id +
      '" aria-expanded="' +
      (open ? "true" : "false") +
      '" data-focus="wine-row-' + b._id +
      (open ? '" aria-controls="wine-detail-' + b._id : "") +
      '">' +
      '<span class="cellar-row__vintage">' +
      vintage +
      "</span>" +
      '<span class="cellar-row__main">' +
      '<span class="cellar-row__producer">' +
      '<span class="cellar-row__mobile-vintage">' + vintage + '</span> ' +
      esc(b.producer || "") +
      "</span>" +
      (b.wine_name ? '<span class="cellar-row__name">' + esc(displayName(b)) + "</span>" : "") +
      (showPlace ? '<span class="cellar-row__origin">' + esc(place) + "</span>" : "") +
      "</span>" +
      '<span class="cellar-row__place' + (showPlace ? "" : " is-redundant") + '">' +
      (showPlace ? esc(place) : "") +
      "</span>" +
      '<span class="cellar-row__qty">' +
      ui.plural(qty, "bottle", "bottles") +
      "</span>" +
      '<span class="cellar-row__drink">' +
      '<span class="cellar-row__status cellar-row__status--' +
      drink.id +
      '">' +
      drink.label +
      "</span>" +
      '<span class="cellar-row__window">' +
      esc(windowText) +
      "</span>" +
      "</span>" +
      '<span class="cellar-row__chevron" aria-hidden="true"></span>' +
      "</button>" +
      detail +
      "</div>"
    );
  }

  function renderGrid() {
    const vis = visibleBottles();
    const totalLabels = bottles.length;
    const totalBottles = bottles.reduce((sum, b) => sum + qtyOf(b), 0);
    const visBottles = vis.reduce((sum, b) => sum + qtyOf(b), 0);
    const filtered = vis.length !== totalLabels || query.trim() || status !== "all" || type !== "all" || country !== "all" || grape !== "all";

    if (filtered) {
      countEl.textContent =
        vis.length +
        " of " +
        totalLabels +
        " labels · " +
        visBottles +
        " bottle" +
        (visBottles === 1 ? "" : "s");
    } else {
      countEl.textContent = totalLabels + " labels · " + totalBottles + " bottles";
    }

    if (!vis.length) {
      const empty = ui.emptyNode("No wines match your search and filters.", [{
        label: "Clear search and filters",
        run: () => {
          status = "all";
          type = "all";
          country = "all";
          grape = "all";
          query = "";
          searchEl.value = "";
          ui.syncSearch(searchEl);
          render();
          searchEl.focus();
        },
      }]);
      empty.classList.add("cellar-empty");
      gridEl.innerHTML = "";
      gridEl.appendChild(empty);
      return;
    }

    const sorted = vis.slice().sort((a, b) => {
      if (sortBy === "producer") {
        const p = producerOf(a).localeCompare(producerOf(b));
        if (p) return p;
        const y = vintageYear(a) - vintageYear(b);
        if (y) return y;
        return String(a.wine_name || "").localeCompare(String(b.wine_name || ""));
      }
      if (sortBy === "grape") {
        const g = grapeOf(a).localeCompare(grapeOf(b));
        if (g) return g;
        const y = vintageYear(a) - vintageYear(b);
        if (y) return y;
        return producerOf(a).localeCompare(producerOf(b));
      }
      const c = countryRank(countryOf(a)) - countryRank(countryOf(b));
      if (c) return c;
      const cc = countryOf(a).localeCompare(countryOf(b));
      if (cc) return cc;
      const r = regionOf(a).localeCompare(regionOf(b));
      if (r) return r;
      const sa = subregionOf(a);
      const sb = subregionOf(b);
      if (sa !== sb) {
        if (!sa) return -1;
        if (!sb) return 1;
        return sa.localeCompare(sb);
      }
      const y = vintageYear(a) - vintageYear(b);
      if (y) return y;
      return producerOf(a).localeCompare(producerOf(b));
    });

    let html = "";
    if (sortBy === "producer" || sortBy === "grape") {
      let lastHead = null;
      sorted.forEach((b) => {
        const head = sortBy === "producer" ? producerOf(b) : grapeOf(b);
        if (head !== lastHead) {
          if (lastHead !== null) html += "</section>";
          html += '<section class="cellar-section">';
          html += '<h2 class="cellar-section__country">' + esc(head) + "</h2>";
          lastHead = head;
        }
        html += rowHtml(b);
      });
      if (lastHead !== null) html += "</section>";
    } else {
      let lastCountry = null;
      let lastRegion = null;
      let lastSub = null;
      sorted.forEach((b) => {
        const ctry = countryOf(b);
        const region = regionOf(b);
        const sub = subregionOf(b);
        if (ctry !== lastCountry) {
          if (lastCountry !== null) html += "</section>";
          html += '<section class="cellar-section">';
          html += '<h2 class="cellar-section__country">' + esc(ctry) + "</h2>";
          lastCountry = ctry;
          lastRegion = null;
          lastSub = null;
        }
        if (region !== lastRegion) {
          html += '<h3 class="cellar-section__region">' + esc(region) + "</h3>";
          lastRegion = region;
          lastSub = null;
        }
        if (sub && sub !== lastSub) {
          html += '<h4 class="cellar-section__sub">' + esc(sub) + "</h4>";
          lastSub = sub;
        }
        html += rowHtml(b);
      });
      if (lastCountry !== null) html += "</section>";
    }
    gridEl.innerHTML = html;
    gridEl.querySelectorAll(".cellar-section").forEach((section) => {
      const heading = section.querySelector(".cellar-section__country");
      let n = 0;
      section.querySelectorAll(".cellar-row").forEach((row) => { n += qtyOf(bottles[Number(row.dataset.id)]); });
      heading.classList.add("col-section-heading");
      const count = document.createElement("span");
      count.className = "col-heading-count";
      count.textContent = ui.plural(n, "bottle", "bottles");
      heading.appendChild(document.createTextNode(" "));
      heading.appendChild(count);
    });
  }

  function activeFilterCount() {
    let n = 0;
    if (status !== "all") n++;
    if (type !== "all") n++;
    if (country !== "all") n++;
    if (grape !== "all") n++;
    return n;
  }

  function syncFiltersToggle() {
    const n = activeFilterCount();
    chipsEl.hidden = !filtersOpen;
    toggleEl.setAttribute("aria-expanded", filtersOpen ? "true" : "false");
    toggleEl.classList.toggle("is-on", filtersOpen || n > 0);
    toggleEl.textContent = n ? "Filters · " + n : "Filters";
  }

  function render() {
    ui.renderPreservingFocus(() => {
      renderChips();
      renderGrid();
      syncFiltersToggle();
    });
  }

  toggleEl.addEventListener("click", () => {
    filtersOpen = !filtersOpen;
    syncFiltersToggle();
  });

  gridEl.addEventListener("click", (e) => {
    const row = e.target.closest(".cellar-row");
    if (!row) return;
    const id = Number(row.dataset.id);
    openId = openId === id ? null : id;
    ui.renderPreservingFocus(renderGrid);
  });

  searchEl.addEventListener("input", () => {
    query = searchEl.value;
    render();
  });

  if (sortEl) {
    sortEl.addEventListener("change", () => {
      sortBy = sortEl.value;
      try { localStorage.setItem("andrewsail-cellar-sort", sortBy); } catch (e) {}
      renderGrid();
    });
  }

  render();
})();
