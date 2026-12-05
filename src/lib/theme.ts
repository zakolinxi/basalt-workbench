import type { CornerStyle, ThemeMode, ThemePalette } from "./types";

const CORNER_KEY = "basalt.corner-style.v1";
const COLOR_TRANSITION_MS = 180;

let transitionTimer: number | null = null;

function beginColorTransition() {
  const root = document.documentElement;
  if (transitionTimer !== null) window.clearTimeout(transitionTimer);
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    root.classList.remove("color-transition");
    transitionTimer = null;
    return;
  }
  root.classList.add("color-transition");
  transitionTimer = window.setTimeout(() => {
    root.classList.remove("color-transition");
    transitionTimer = null;
  }, COLOR_TRANSITION_MS);
}

export function resolveTheme(mode: ThemeMode): "dark" | "light" {
  if (mode === "system") {
    return window.matchMedia?.("(prefers-color-scheme: light)").matches
      ? "light"
      : "dark";
  }
  return mode;
}

export function applyTheme(mode: ThemeMode) {
  const resolved = resolveTheme(mode);
  const root = document.documentElement;
  if (root.dataset.theme && root.dataset.theme !== resolved) {
    beginColorTransition();
  }
  try { localStorage.setItem("basalt.theme-mode.v1", mode); } catch { /* optional startup hint */ }
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  const themeColor = resolved === "light" ? "#faf9f5" : "#111316";
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute("content", themeColor);
  document
    .querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
    ?.setAttribute("content", resolved);
}

export function applyPalette(palette: ThemePalette) {
  const root = document.documentElement;
  if (root.dataset.palette && root.dataset.palette !== palette) {
    beginColorTransition();
  }
  root.dataset.palette = palette;
}

export function loadCornerStyle(): CornerStyle {
  try {
    return localStorage.getItem(CORNER_KEY) === "sharp" ? "sharp" : "round";
  } catch {
    return "round";
  }
}

export function applyCornerStyle(style: CornerStyle) {
  document.documentElement.dataset.corners = style;
  try {
    localStorage.setItem(CORNER_KEY, style);
  } catch {
    /* preference is optional */
  }
}

export function watchSystemTheme(callback: () => void): () => void {
  const media = window.matchMedia?.("(prefers-color-scheme: light)");
  if (!media) return () => {};
  const listener = () => callback();
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
