import { smoke } from "./lib/browser-smoke.mjs";
await smoke('import "./scripts/fixtures/sidebar.tsx";', "Sidebar", [
  "sidebar-desktop.png",
  "sidebar-drawer.png",
]);
