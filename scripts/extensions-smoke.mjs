import { smoke } from "./lib/browser-smoke.mjs";
const daylight = process.argv.includes("--daylight");
await smoke(
  'import "./scripts/fixtures/extensions.tsx";',
  "Extension center",
  daylight ? ["daylight-extensions.png", "daylight-extensions-mobile.png", "daylight-install.png"] : [
    "extensions-desktop.png",
    "extensions-mobile.png",
    "extensions-plugin-review.png",
  ],
  "package-review",
  daylight ? "daylight" : "",
);
