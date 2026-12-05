// Restore the last confirmed preference before the application bundle paints.
(() => {
  try {
    const mode = localStorage.getItem("basalt.theme-mode.v1");
    if (!["light", "dark", "system"].includes(mode)) return;
    const light = mode === "light" || (mode === "system" && matchMedia("(prefers-color-scheme: light)").matches);
    const root = document.documentElement;
    root.dataset.theme = root.style.colorScheme = light ? "light" : "dark";
    document.querySelector('meta[name="theme-color"]').content = light ? "#faf9f5" : "#111316";
  } catch { /* Storage is optional on first launch. */ }
})();
