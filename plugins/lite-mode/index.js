(() => {
  "use strict";
  if (window.__koreLiteStarted) return;
  window.__koreLiteStarted = true;

  const KEY = "kore.lite.enabled";
  const ATTR = "data-kore-lite";
  const root = document.documentElement;
  let on = false;
  try {
    on = localStorage.getItem(KEY) === "1";
  } catch (e) {}

  function apply() {
    if (on) root.setAttribute(ATTR, "true");
    else root.removeAttribute(ATTR);
  }

  function mount() {
    if (document.querySelector("[data-kore-lite-toggle]")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("data-kore-lite-toggle", "");
    btn.title = "Modo lite: menos efeitos, mesmas animacoes de trabalho";
    const paint = () => {
      btn.textContent = on ? "\u26a1 Lite ON" : "\u26a1 Lite OFF";
      btn.setAttribute("aria-pressed", String(on));
    };
    paint();
    btn.addEventListener("click", () => {
      on = !on;
      try {
        localStorage.setItem(KEY, on ? "1" : "0");
      } catch (e) {}
      apply();
      paint();
    });
    document.body.appendChild(btn);
  }

  apply();
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount, { once: true });
})();
