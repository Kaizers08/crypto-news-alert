"use strict";
/* Loaded before the page is drawn, so the wrong colours never flash. */
(() => {
  const root = document.documentElement, start = "dark";
  let saved = null;
  try { saved = localStorage.getItem("theme"); } catch { /* Private mode: starts dark. */ }
  const show = () => {
    const theme = saved === "light" || saved === "dark" ? saved : start;
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#141517" : "#f1f2f3";
    const button = document.getElementById("theme");
    if (button) { button.title = theme === "dark" ? "Light mode" : "Dark mode"; button.setAttribute("aria-label", button.title); }
  };
  show();
  document.addEventListener("DOMContentLoaded", () => {
    show();
    document.getElementById("theme").addEventListener("click", () => {
      saved = root.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem("theme", saved); } catch { /* Lasts until the app is closed. */ }
      show();
    });
  });
})();
/* Ask for the data while the rest of the page is still loading. */
window.early = fetch("data/app.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
