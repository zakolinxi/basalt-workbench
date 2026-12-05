import { smoke } from "./lib/browser-smoke.mjs";

await smoke(
  'import "./scripts/fixtures/inspector.tsx";',
  "Workspace inspector",
  ["inspector-plan.png", "inspector-mobile.png", "inspector-agents.png"],
  "agents",
  "",
  ["./CodeEditorView"], // The mock workspace has no editable file. Vite builds Monaco separately.
);
