import { smoke } from "./lib/browser-smoke.mjs";
await smoke('import "./scripts/fixtures/providers.tsx";', "Provider registry", [
  "providers-desktop.png",
  "providers-mobile.png",
]);
