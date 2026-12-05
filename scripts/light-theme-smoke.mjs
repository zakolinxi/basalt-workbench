import { smoke } from "./lib/browser-smoke.mjs";
await smoke(
  'import "./scripts/fixtures/light-theme.tsx";',
  "Independently designed light theme",
  ["daylight-workbench.png", "daylight-mobile.png", "daylight-iris.png"],
  "iris",
);
