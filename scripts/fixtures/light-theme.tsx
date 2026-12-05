import { createRoot } from "react-dom/client";
import { ChatView } from "../../src/components/ChatView";
import { Rail } from "../../src/components/Rail";
import { applyPalette, applyTheme } from "../../src/lib/theme";
import { api } from "../../src/lib/api";
import { useAppStore as store } from "../../src/lib/store";
import type { Message, Project, Session, Task } from "../../src/lib/types";
import "../../src/styles.css";
import "../../src/components/conversation.css";
import "../../src/components/agent-surfaces.css";

const now = new Date().toISOString();
const project = {
  id: "p",
  name: "Northstar Studio",
  path: "D:/projects/northstar",
  createdAt: now,
  lastOpenedAt: now,
} as Project;
const session = {
  id: "s",
  title: "检查扩展安装流程",
  projectId: "p",
  mode: "agent",
  model: "Workspace",
  createdAt: now,
  updatedAt: now,
} as Session;
const task = {
  id: "t",
  sessionId: "s",
  projectId: "p",
  title: "检查插件配置",
  goal: "检查插件配置",
  status: "waitingApproval",
  model: "Workspace",
  createdAt: now,
  updatedAt: now,
  providerId: "fixture",
  plan: [
    { title: "阅读插件清单", status: "completed" },
    { title: "核对服务器权限", status: "in_progress" },
  ],
} as unknown as Task;
const messages = [
  {
    id: "m1",
    sessionId: "s",
    role: "user",
    content:
      "请检查文档插件的安装流程。我希望先读工作流说明，再决定要不要连接它的 MCP 服务器。",
    model: "Workspace",
    attachments: [],
    createdAt: now,
  },
  {
    id: "m2",
    sessionId: "s",
    role: "assistant",
    content:
      "安装时只复制插件文件。你可以在扩展中心先读说明，确认启动命令和目标地址后，再启用服务器。",
    model: "Workspace",
    attachments: [],
    createdAt: now,
  },
] as unknown as Message[];
store.setState({
  view: "workbench",
  appVersion: "0.3.1",
  dataDir: "D:/Basalt",
  projects: [project],
  currentProjectId: "p",
  sessions: [session],
  currentSessionId: "s",
  messages,
  tasks: [task],
  activeTaskId: "t",
  providers: [],
  pendingApprovals: [
    {
      callId: "approve",
      taskId: "t",
      name: "run_command",
      args: {
        command: "npm run test:extensions-ui",
        cwd: "D:/projects/northstar",
      },
      reason: "验证扩展安装前后的权限状态。",
    },
  ],
  layout: {
    ...store.getState().layout,
    sidebarCollapsed: innerWidth < 821,
    rightCollapsed: true,
    sidebarWidth: 252,
    terminalCollapsed: true,
  },
  notify: () => {},
});
api.runMetrics = api.usageStats = api.contextUsage = async () => null;
api.resolveApproval = async () => true;
applyTheme("light");
applyPalette(location.search.includes("iris") ? "iris" : "basalt");

function Preview() {
  return <div className="app-shell"><Rail /><main className="app-body"><div className="workbench"><div className="main-area"><header className="topbar"><span className="crumb">{project.name}</span><span className="sep">/</span><span className="crumb">{session.title}</span></header><div className="workspace-row"><ChatView /></div></div></div></main></div>;
}
createRoot(document.getElementById("root")!, {
  onUncaughtError: (e) =>
    parent.postMessage(
      "RENDER: " + String((e as Error).stack).replaceAll("\n", " | "),
      location.origin,
    ),
}).render(<Preview />);

const wait = () => new Promise((r) => setTimeout(r, 60));
function check(value: unknown, message: string): asserts value {
  if (!value) throw Error(message);
}
function luminance(value: string) {
  const c = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true })!;
  c.clearRect(0, 0, 1, 1);
  c.fillStyle = value;
  c.fillRect(0, 0, 1, 1);
  const rgb = [...c.getImageData(0, 0, 1, 1).data]
    .slice(0, 3)
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrastText(el: Element, bg: Element) {
  const fg = getComputedStyle(el).color;
  const surface = getComputedStyle(bg).backgroundColor;
  const a = luminance(fg),
    b = luminance(surface);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
async function test() {
  await wait();
  const root = document.documentElement;
  check(
    root.dataset.theme === "light",
    "preview must render light at first paint",
  );
  const body = document.querySelector(".app-body")!;
  const bg = getComputedStyle(body).backgroundColor;
  const swatches = [
    "basalt",
    "forest",
    "mint",
    "honey",
    "parchment",
    "ocean",
    "iris",
  ] as const;
  for (const palette of swatches) {
    applyPalette(palette);
    const accent = document.createElement("span"),
      label = document.createElement("span");
    accent.className = "btn primary";
    label.textContent = "check";
    accent.append(label);
    document.body.append(accent);
    const ratio = contrastText(label, accent);
    accent.remove();
    check(ratio >= 4.5, "accent contrast " + palette + ": " + ratio);
    check(
      getComputedStyle(body).backgroundColor === bg,
      "palette changed neutral surface " + palette,
    );
  }
  const user = document.querySelector(".msg.user .msg-body")!,
    copy = document.querySelector(".msg.assistant .msg-body")!;
  const surface = document.querySelector(".chat-col")!;
  const userContrast = contrastText(user, user);
  check(
    userContrast >= 4.5 && contrastText(copy, surface) >= 4.5,
    "message contrast " + userContrast,
  );
  const selected = document.querySelector('.sn-link[aria-current="page"]')!;
  check(
    getComputedStyle(selected).backgroundColor !== "rgba(0, 0, 0, 0)",
    "selected nav state",
  );
  const rail = document.querySelector(".sn-shell") || document.querySelector(".sn-tabs")!;
  check(getComputedStyle(surface).backgroundColor !== getComputedStyle(rail).backgroundColor, "navigation and reading surface collapsed");
  applyTheme("dark");
  check(root.style.colorScheme === "dark" && getComputedStyle(surface).backgroundColor !== bg, "dark mode switch");
  applyTheme("light");
  check(getComputedStyle(body).backgroundColor === bg, "light surface did not restore");
  applyPalette("ocean");
  return (
    "PASS " +
    innerWidth +
    "x" +
    innerHeight +
    " · seven light palettes · message and navigation contrast"
  );
}
if (location.search.includes("test"))
  test()
    .then((v) => parent.postMessage(v, location.origin))
    .catch((e) => parent.postMessage("FAIL: " + e.stack, location.origin));
