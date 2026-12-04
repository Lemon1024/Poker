(() => {
  "use strict";
  const nav = document.querySelector("[data-product-nav]");
  if (!nav) return;
  const entries = [
    ["home", "首页", "index.html", "M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9"],
    ["gto", "GTO", "preflop/index.html", "M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18"],
    ["profile", "我的", "profile/index.html", "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"]
  ];
  const svgNamespace = "http://www.w3.org/2000/svg";
  for (const [id, label, path, drawing] of entries) {
    const link = document.createElement("a");
    link.href = (nav.dataset.root || "") + path;
    if (document.body.dataset.page === id) link.setAttribute("aria-current", "page");
    const icon = document.createElementNS(svgNamespace, "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS(svgNamespace, "path");
    shape.setAttribute("d", drawing);
    icon.append(shape);
    const text = document.createElement("span");
    text.textContent = label;
    link.append(icon, text);
    nav.append(link);
  }
})();
