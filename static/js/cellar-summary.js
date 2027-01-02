(function () {
  const target = document.querySelector("[data-cellar-summary]");
  if (!target) return;
  fetch("/cellar/wines/")
    .then((response) => {
      if (!response.ok) throw new Error("Cellar summary unavailable");
      return response.text();
    })
    .then((html) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const meta = doc.querySelector('meta[name="cellar-summary"]');
      if (meta) target.textContent = meta.getAttribute("content") || "";
    })
    .catch(() => {
      target.hidden = true;
    });
})();
