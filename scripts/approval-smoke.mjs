import { smoke } from "./lib/browser-smoke.mjs";
await smoke(
  'import "./scripts/fixtures/approval.tsx";',
  "Approval and appearance",
  ["approval-dark.png", "approval-light.png"],
);
