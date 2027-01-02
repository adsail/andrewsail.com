(function () {
  const raw = window.AIRPORTS;
  const airports = (Array.isArray(raw) ? raw : (raw && raw.airports) || []).map((a) => ({
    ...a,
    id: a.ident,
  }));
  const listEl = document.getElementById("map-list");
  const chipsEl = document.getElementById("map-chips");
  const searchEl = document.getElementById("map-filter");
  const countEl = document.getElementById("map-count");
  const regionEl = document.getElementById("map-region");
  const mapStatus = document.getElementById("map-status");
  const sectionalEl = document.getElementById("map-sectional");
  const overviewEl = document.getElementById("map-overview");
  const ui = window.AndrewSailCollection;

  const NEW_ENGLAND = new Set(["MA", "ME", "NH", "VT", "RI", "CT"]);
  const WEST = new Set(["NV", "CA", "OR", "WA", "AZ", "UT", "ID", "MT", "WY", "CO", "NM", "AK", "HI"]);

  let region = "New England";
  let query = "";
  let activeId = null;
  const markers = {};
  let popup = null;
  let sectionalOn = true;

  // FAA New York + Montreal + Halifax mosaic, Jul 09 2026 cycle, clipped to NE.
  const SECTIONAL = {
    url: "/flying/airports/ne-sectional.webp",
    // NW, NE, SE, SW in WGS84 — matches gdalwarp -te -75.2 40.3 -66.5 47.6
    coordinates: [
      [-75.2, 47.6],
      [-66.4998167, 47.6],
      [-66.4998167, 40.2998722],
      [-75.2, 40.2998722],
    ],
  };

  const OVERVIEW_URL = "/flying/airports/ne-sectional-overview.webp";
  let mapReady = false;

  function showMapError(message) {
    mapStatus.textContent = "";
    const text = document.createElement("span");
    text.textContent = message;
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "col-button";
    retry.textContent = "Reload page";
    retry.addEventListener("click", () => window.location.reload());
    mapStatus.appendChild(text);
    mapStatus.appendChild(retry);
    mapStatus.classList.add("is-error");
    mapStatus.hidden = false;
  }

  function ensureSectionalLayer() {
    if (!map) return;
    try {
      if (!map.isStyleLoaded() && !map.getSource("ne-sectional")) return;
      if (sectionalOn && !map.getSource("ne-sectional")) {
        map.addSource("ne-sectional", {
          type: "image",
          url: OVERVIEW_URL,
          coordinates: SECTIONAL.coordinates,
        });
      }
      if (map.getSource("ne-sectional") && !map.getLayer("ne-sectional")) {
        map.addLayer({
          id: "ne-sectional",
          type: "raster",
          source: "ne-sectional",
          paint: { "raster-opacity": 0.92, "raster-fade-duration": 0 },
        });
      }
      if (sectionalOn && map.getZoom() >= 8.5 && !map.getSource("ne-sectional-detail")) {
        map.addSource("ne-sectional-detail", {
          type: "image",
          url: SECTIONAL.url,
          coordinates: SECTIONAL.coordinates,
        });
        map.addLayer({
          id: "ne-sectional-detail",
          type: "raster",
          source: "ne-sectional-detail",
          paint: { "raster-opacity": 0.92, "raster-fade-duration": 0 },
        });
      }
      ["ne-sectional", "ne-sectional-detail"].forEach((id) => {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", sectionalOn ? "visible" : "none");
      });
    } catch (err) {
      console.error("sectional layer failed", err);
    }
  }

  function themeName() {
    if (window.AndrewSailMapTheme) return AndrewSailMapTheme.current();
    return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  }
  function themeStyle() {
    if (window.AndrewSailMapTheme) return AndrewSailMapTheme.styleUrl(themeName());
    return themeName() === "light"
      ? "https://tiles.openfreemap.org/styles/liberty"
      : "https://tiles.openfreemap.org/styles/dark";
  }

  let map = null;
  try {
    if (!window.maplibregl) throw new Error("Map library unavailable");
    map = new maplibregl.Map({
      container: "map",
      style: themeStyle(),
      center: [-96, 39.2],
      zoom: 3.3,
      pitch: 10,
      bearing: -6,
      attributionControl: false,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
  } catch (err) {
    map = null;
    showMapError("The map could not load. You can still browse and search the airport list.");
    sectionalEl.disabled = true;
  }


  function regionOf(a) {
    if (NEW_ENGLAND.has(a.state)) return "New England";
    if (WEST.has(a.state)) return "West";
    return "Other";
  }

  function visibleAirports(selectedRegion) {
    const chosen = selectedRegion || region;
    const q = ui.fold(query.trim());
    return airports.filter((a) => {
      if (chosen === "New England" && regionOf(a) !== "New England") return false;
      if (chosen === "West" && regionOf(a) !== "West") return false;
      if (!q) return true;
      return [a.ident, a.name, a.city, a.state].some((v) => ui.fold(v).includes(q));
    });
  }

  function landingsLabel(a) {
    if (a.landings == null) return "not in the logbook";
    return ui.plural(a.landings, "landing", "landings");
  }

  function countLabel(a) {
    if (a.landings == null) return "—";
    return ui.plural(a.landings, "landing", "landings");
  }

  function placeLine(a) {
    return [a.city, a.state].filter(Boolean).join(", ");
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function pinKind(a) {
    return a.home ? "home" : "logbook";
  }

  function boundsPadding() {
    const mobile = window.matchMedia("(max-width: 860px)").matches;
    return mobile
      ? { top: 40, bottom: 56, left: 32, right: 32 }
      : { top: 80, bottom: 96, left: 80, right: 96 };
  }

  let labelsDirty = true;
  function clearSelection() {
    activeId = null;
    const previousPopup = popup;
    popup = null;
    if (previousPopup) previousPopup.remove();
    overviewEl.hidden = true;
    document.querySelectorAll(".map-card").forEach((el) => {
      el.classList.remove("is-active");
      el.setAttribute("aria-pressed", "false");
    });
    Object.values(markers).forEach((m) => {
      m.getElement().classList.remove("is-active");
      m.getElement().setAttribute("aria-pressed", "false");
    });
  }

  function fitVisible(opts) {
    if (!map) return;
    const vis = visibleAirports().filter((a) => a.lat && a.lng);
    if (!vis.length) return;
    const bounds = new maplibregl.LngLatBounds();
    vis.forEach((a) => bounds.extend([a.lng, a.lat]));
    map.fitBounds(bounds, {
      padding: boundsPadding(),
      pitch: vis.length === 1 ? 22 : 10,
      bearing: -6,
      maxZoom: vis.length === 1 ? 10.8 : 12,
      duration: (opts && opts.instant) || ui.reducedMotion() ? 0 : 900,
      essential: false,
    });
  }

  function renderChips() {
    chipsEl.innerHTML = "";
    ["All", "New England", "West"].forEach((value) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.focus = "airport-region-" + value;
      btn.textContent = value;
      const count = document.createElement("span");
      count.className = "col-chip-count";
      count.textContent = String(visibleAirports(value).length);
      count.setAttribute("aria-label", ", " + ui.plural(visibleAirports(value).length, "airport", "airports"));
      btn.appendChild(document.createTextNode(" "));
      btn.appendChild(count);
      btn.setAttribute("aria-pressed", region === value ? "true" : "false");
      if (region === value) btn.classList.add("is-on");
      btn.addEventListener("click", () => {
        region = value;
        clearSelection();
        render();
        fitVisible();
      });
      chipsEl.appendChild(btn);
    });
    sectionalEl.classList.toggle("is-on", sectionalOn);
    sectionalEl.setAttribute("aria-pressed", sectionalOn ? "true" : "false");
  }

  function popupHtml(a) {
    return `<div class="popup-meta">${escapeHtml(a.ident)}${a.home ? " · Home field" : ""}</div>
      <p class="popup-name">${escapeHtml(a.name)}</p>
      <p class="popup-blurb">${escapeHtml(placeLine(a))}<br>${escapeHtml(landingsLabel(a))}</p>`;
  }

  function showPopup(a) {
    const previousPopup = popup;
    popup = null;
    if (previousPopup) previousPopup.remove();
    if (!map) return;
    popup = new maplibregl.Popup({ offset: 22, closeButton: true, closeOnClick: true, maxWidth: "240px" })
      .setLngLat([a.lng, a.lat])
      .setHTML(popupHtml(a))
      .addTo(map);
    const current = popup;
    popup.on("close", () => { if (popup === current) clearSelection(); });
  }

  function focusAirport(a, fly) {
    activeId = a.id;
    document.querySelectorAll(".map-card").forEach((el) => {
      el.classList.toggle("is-active", el.dataset.id === a.id);
    });
    Object.entries(markers).forEach(([id, m]) => {
      m.getElement().classList.toggle("is-active", id === a.id);
    });
    document.querySelectorAll(".map-card").forEach((el) => {
      el.setAttribute("aria-pressed", el.dataset.id === a.id ? "true" : "false");
    });
    Object.entries(markers).forEach(([id, m]) => {
      m.getElement().setAttribute("aria-pressed", id === a.id ? "true" : "false");
    });
    if (map && a.lng && a.lat && fly !== false) {
      const target = {
        center: [a.lng, a.lat],
        zoom: Math.max(map.getZoom(), 10.6),
        pitch: 24,
        bearing: -6,
        offset: window.matchMedia("(max-width: 860px)").matches ? [0, 90] : [0, 0],
      };
      if (ui.reducedMotion()) map.jumpTo(target);
      else map.flyTo({ ...target, speed: 0.85, essential: false });
      showPopup(a);
    }
    overviewEl.hidden = !map;
  }

  function resetAll() {
    region = "All";
    query = "";
    searchEl.value = "";
    ui.syncSearch(searchEl);
    clearSelection();
    render();
    fitVisible();
    searchEl.focus();
  }

  function renderList() {
    const vis = visibleAirports().slice().sort((a, b) => (b.landings || 0) - (a.landings || 0));
    listEl.innerHTML = "";
    const landings = vis.reduce((sum, a) => sum + (Number(a.landings) || 0), 0);
    regionEl.textContent = region === "All" ? "All airports" : region;
    countEl.textContent = ui.plural(vis.length, "airport", "airports") + " · " + ui.plural(landings, "landing", "landings");
    if (!vis.length) {
      const elsewhere = visibleAirports("All").length;
      const actions = [];
      if (elsewhere) {
        actions.push({
          label: "Show " + ui.plural(elsewhere, "match", "matches") + " in all airports",
          run: () => {
            region = "All";
            clearSelection();
            render();
            fitVisible();
            searchEl.focus();
          },
        });
      }
      actions.push({ label: "Clear search and filters", run: resetAll });
      const area = region === "All" ? "" : " in " + region;
      listEl.appendChild(ui.emptyNode("No airports" + area + " match “" + query.trim() + "”.", actions));
      return;
    }
    vis.forEach((a) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "map-card col-card" + (a.id === activeId ? " is-active" : "");
      btn.dataset.id = a.id;
      btn.dataset.focus = "airport-" + a.id;
      btn.setAttribute("aria-pressed", a.id === activeId ? "true" : "false");
      btn.innerHTML = `
        <span class="map-card__row">
          <span class="map-card__body">
            <span class="map-card__ident"><span class="col-kicker">${escapeHtml(a.ident)}</span>${a.home ? '<span class="col-badge col-badge--home">Home field</span>' : ""}</span>
            <span class="map-card__name">${escapeHtml(a.name)}</span>
            <span class="map-card__meta">${escapeHtml(placeLine(a))}</span>
          </span>
          <span class="map-card__count col-count">${escapeHtml(countLabel(a))}</span>
        </span>`;
      btn.addEventListener("click", () => focusAirport(a));
      listEl.appendChild(btn);
    });
  }

  function renderMarkers() {
    if (!map) return;
    labelsDirty = true;
    const vis = new Set(visibleAirports().map((a) => a.id));
    airports.forEach((a) => {
      if (!a.lat || !a.lng) return;
      if (!markers[a.id]) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "map-pin " + pinKind(a);
        el.setAttribute("aria-label", a.ident + ", " + a.name + (a.home ? ", Home field" : "") + ", " + landingsLabel(a));
        el.setAttribute("aria-pressed", a.id === activeId ? "true" : "false");
        el.title = a.ident + " — " + a.name;
        el.innerHTML = `<span class="map-pin__ident">${escapeHtml(a.ident)}</span><div class="map-marker"></div>`;
        const marker = new maplibregl.Marker({ element: el, anchor: "bottom" })
          .setLngLat([a.lng, a.lat])
          .addTo(map);
        el.setAttribute("aria-label", a.ident + ", " + a.name + (a.home ? ", Home field" : "") + ", " + landingsLabel(a));
        el.addEventListener("click", (event) => {
          // Keep the marker click from reaching the map and immediately closing its popup.
          event.stopPropagation();
          focusAirport(a);
        });
        markers[a.id] = marker;
      }
      markers[a.id].getElement().style.display = vis.has(a.id) ? "flex" : "none";
      markers[a.id].getElement().classList.toggle("is-active", a.id === activeId);
    });
  }

  // Keep every pin visible, but hide labels that would cover a higher-priority label.
  function declutterLabels() {
    if (!map) return;
    const container = document.getElementById("map").getBoundingClientRect();
    const obstacles = [...document.querySelectorAll(".map-tools button, .map-legend, .maplibregl-ctrl-top-right .maplibregl-ctrl-group")]
      .filter((el) => !el.hidden && el.offsetParent !== null)
      .map((el) => el.getBoundingClientRect());
    const ordered = airports.slice().sort((a, b) => {
      const score = (x) => (x.id === activeId ? 10000 : 0) + (x.home ? 1000 : 0) + (Number(x.landings) || 0);
      return score(b) - score(a);
    });
    const placed = obstacles.slice();
    ordered.forEach((a) => {
      const marker = markers[a.id];
      if (!marker) return;
      const el = marker.getElement();
      const label = el.querySelector(".map-pin__ident");
      label.classList.remove("is-colliding");
      if (el.style.display === "none") return;
      label.style.transform = "";
      const r = label.getBoundingClientRect();
      const overlaps = (box) => placed.some((o) =>
        box.left < o.right + 2 && box.left + box.width > o.left - 2 &&
        box.top < o.bottom + 2 && box.top + box.height > o.top - 2);
      const candidates = [[0, 0], [0, 38], [-r.width * .65, 0], [r.width * .65, 0], [0, -20]];
      let chosen = null;
      for (const [dx, dy] of candidates) {
        const box = { left: r.left + dx, top: r.top + dy, width: r.width, height: r.height };
        if (!overlaps(box) && box.left >= container.left && box.left + box.width <= container.right &&
            box.top >= container.top && box.top + box.height <= container.bottom) {
          chosen = [dx, dy, box];
          break;
        }
      }
      if (chosen) {
        label.style.transform = "translate(" + chosen[0] + "px," + chosen[1] + "px)";
        placed.push({ left: chosen[2].left, right: chosen[2].left + r.width, top: chosen[2].top, bottom: chosen[2].top + r.height });
      } else {
        label.classList.add("is-colliding");
      }
    });
  }

  function clearMarkers() {
    Object.keys(markers).forEach((id) => {
      markers[id].remove();
      delete markers[id];
    });
  }

  function render() {
    ui.renderPreservingFocus(() => {
      renderChips();
      renderList();
      renderMarkers();
    });
  }

  let searchTimer;
  searchEl.addEventListener("input", () => {
    query = searchEl.value;
    clearSelection();
    render();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => fitVisible(), 350);
  });

  sectionalEl.addEventListener("click", () => {
    sectionalOn = !sectionalOn;
    ensureSectionalLayer();
    render();
  });

  overviewEl.addEventListener("click", () => {
    const previous = activeId;
    clearSelection();
    fitVisible();
    const card = [...listEl.querySelectorAll(".map-card")].find((el) => el.dataset.id === previous);
    (card || searchEl).focus({ preventScroll: true });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && activeId && e.target !== searchEl) {
      clearSelection();
    }
  });

  render();

  if (map) {
    let themeStyleReady = false;
    map.on("load", function () {
      mapReady = true;
      mapStatus.hidden = true;
      render();
      fitVisible({ instant: true });
      ensureSectionalLayer();
      map.resize();
      themeStyleReady = true;
      const attribution = document.querySelector(".maplibregl-ctrl-attrib");
      if (attribution && window.matchMedia("(max-width: 860px)").matches) {
        attribution.classList.remove("maplibregl-compact-show");
        attribution.removeAttribute("open");
      }
    });
    map.on("style.load", function () {
      ensureSectionalLayer();
      if (!themeStyleReady) {
        themeStyleReady = true;
        return;
      }
      clearMarkers();
      renderMarkers();
      map.resize();
    });
    map.on("idle", function () {
      if (mapReady) ensureSectionalLayer();
      declutterLabels();
    });
    map.on("move", declutterLabels);
    map.on("render", function () {
      if (labelsDirty) {
        labelsDirty = false;
        declutterLabels();
      }
    });
    map.on("error", function (err) {
      const id = err && err.sourceId;
      if (id === "ne-sectional" || id === "ne-sectional-detail") {
        showMapError("The sectional chart could not load. The airport list is still available.");
      } else if (!mapReady) {
        showMapError("The map could not load. You can still browse and search the airport list.");
      }
    });
    document.addEventListener("andrewsail-map-theme", function () {
      map.setStyle(themeStyle());
    });
    window.addEventListener("resize", function () { map.resize(); });
  }
})();
