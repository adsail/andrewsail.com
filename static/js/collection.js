(function () {
  function renderPreservingFocus(render) {
    const active = document.activeElement;
    const key = active && active.getAttribute ? active.getAttribute("data-focus") : null;
    render();
    if (key) {
      const next = [...document.querySelectorAll("[data-focus]")].find((el) => el.getAttribute("data-focus") === key);
      if (next) next.focus({ preventScroll: true });
    }
  }
  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function fold(s) {
    return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }
  function plural(n, one, many) {
    return n + " " + (n === 1 ? one : many);
  }
  function syncSearch(input) {
    document.querySelectorAll("[data-clear]").forEach((btn) => {
      if (btn.getAttribute("data-clear") === input.id) btn.hidden = !input.value;
    });
  }
  function clearSearch(input) {
    input.value = "";
    syncSearch(input);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function emptyNode(message, actions) {
    const wrap = document.createElement("div");
    wrap.className = "col-empty";
    const p = document.createElement("p");
    p.textContent = message;
    wrap.appendChild(p);
    const row = document.createElement("div");
    row.className = "col-empty__actions";
    actions.forEach((a) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "col-button";
      b.textContent = a.label;
      b.addEventListener("click", a.run);
      row.appendChild(b);
    });
    wrap.appendChild(row);
    return wrap;
  }
  document.querySelectorAll(".map-search input").forEach((input) => {
    input.addEventListener("input", () => syncSearch(input));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && input.value) {
        e.preventDefault();
        clearSearch(input);
      }
    });
  });
  document.querySelectorAll("[data-clear]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.getAttribute("data-clear"));
      clearSearch(input);
      input.focus();
    });
  });
  window.AndrewSailCollection = { renderPreservingFocus, reducedMotion, fold, plural, syncSearch, emptyNode };
})();
