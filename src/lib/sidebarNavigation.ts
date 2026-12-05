import { useSyncExternalStore } from "react";
import { useAppStore } from "./store";
const media = "(max-width: 820px)";
const narrow = () => window.matchMedia(media).matches;
function subscribe(fn: () => void) {
  const m = window.matchMedia(media);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
}
export const useNarrowSidebar = () =>
  useSyncExternalStore(subscribe, narrow, () => false);
export function toggleWorkspaceSidebar() {
  const s = useAppStore.getState();
  if (narrow()) s.setWorkspaceDrawer(!s.workspaceDrawerOpen);
  else s.setLayout({ sidebarCollapsed: !s.layout.sidebarCollapsed });
}
export const clampSidebarWidth = (w: number) => Math.min(380, Math.max(232, w));
