// Real navigation components and isolated demo state. No pairing or model credentials.
import React, { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Rail } from "../../src/components/Rail";
import { guardViewExit, useAppStore as store } from "../../src/lib/store";
import { toggleWorkspaceSidebar } from "../../src/lib/sidebarNavigation";
import { api } from "../../src/lib/api";
import type { Project, Session, Task } from "../../src/lib/types";
import "../../src/styles.css";
const day = (n = 0) => new Date(Date.now() - n * 86400000).toISOString();
const projects: Project[] = [
  ["p", "Basalt Workbench"],
  ["q", "Design Notes"],
].map(([id, name]) => ({
  id,
  name,
  path: `D:/projects/${name.toLowerCase().replaceAll(" ", "-")}`,
  createdAt: day(3),
  lastOpenedAt: day(),
}));
const session = (
  id: string,
  title: string,
  projectId = "p",
  n = 0,
): Session => ({
  id,
  title,
  projectId,
  mode: "agent",
  model: "Workspace",
  createdAt: day(n),
  updatedAt: day(n),
});
const sessions = [
  session("a", "检查设置页的保存逻辑"),
  session("b", "统一供应商连接状态"),
  session("c", "梳理项目入口", "p", 1),
  session("d", "移动端导航验收", "p", 4),
  session("e", "项目检查清单", "q"),
];
const task: Task = {
  id: "job",
  sessionId: "b",
  projectId: "p",
  title: "检查目录返回值",
  status: "waitingApproval",
  model: "Workspace",
  createdAt: day(),
  updatedAt: day(),
  plan: [],
  goal: "",
  providerId: "demo",
};
let next = 1;
store.setState({
  projects,
  sessions,
  tasks: [task],
  pendingApprovals: [
    {
      taskId: "job",
      callId: "approval",
      toolCallId: "t",
      name: "write_file",
      args: {},
      reason: "demo",
    },
  ],
  currentProjectId: "p",
  currentSessionId: "a",
  appVersion: "0.3.1",
  view: "workbench",
  selectSession: async (id) => store.setState({ currentSessionId: id }),
  setCurrentProject: async (id) =>
    store.setState({
      currentProjectId: id,
      currentSessionId:
        store.getState().sessions.find((s) => s.projectId === id)?.id ?? null,
    }),
  newSession: async () => {
    const s = session(
      "new" + next++,
      "新会话",
      store.getState().currentProjectId!,
    );
    store.setState((v) => ({
      sessions: [s, ...v.sessions],
      currentSessionId: s.id,
    }));
    return s;
  },
  deleteSession: async (id) =>
    store.setState((s) => ({
      sessions: s.sessions.filter((r) => r.id !== id),
      currentSessionId: s.currentSessionId === id ? null : s.currentSessionId,
    })),
  removeProject: async (id) =>
    store.setState((s) => ({
      projects: s.projects.filter((p) => p.id !== id),
      currentProjectId: null,
      currentSessionId: null,
    })),
  setTheme: async (theme) =>
    store.setState((s) => ({ settings: { ...s.settings, theme } })),
});
api.browseDirectories = async () => ({
  path: "D:/Preview",
  parent: null,
  home: "D:/Preview",
  entries: [],
});
api.projectAdd = async () => {
  const p = {
    ...projects[0],
    id: "preview",
    name: "Preview",
    path: "D:/Preview",
  };
  store.setState((s) => ({
    projects: s.projects.some((x) => x.id === p.id)
      ? s.projects
      : [...s.projects, p],
  }));
  return p;
};
store.setState({
  addProject: async (id) => store.getState().setCurrentProject(id),
});
const pageNames = {
  workbench: "工作台",
  providers: "供应商",
  extensions: "扩展",
  images: "图像工作区",
  settings: "设置",
};
function Preview() {
  const v = store((s) => s.view),
    id = store((s) => s.currentSessionId),
    rows = store((s) => s.sessions),
    theme = store((s) => s.settings.theme);
  useEffect(() => {
    document.documentElement.dataset.theme =
      theme === "system"
        ? matchMedia("(prefers-color-scheme: light)").matches
          ? "light"
          : "dark"
        : theme;
  }, [theme]);
  return (
    <div className="app-shell">
      <Rail />
      <main
        className="app-body"
        style={{ padding: "clamp(14px,4vw,64px)", overflow: "auto" }}
      >
        <div style={{ maxWidth: 580, margin: "auto", width: "100%" }}>
          <small style={{ color: "var(--fg-2)" }}>
            BASALT / 侧边栏交互预览
          </small>
          <h1>{pageNames[v]}</h1>
          <p>
            {v === "workbench"
              ? (rows.find((s) => s.id === id)?.title ?? "选择或新建会话")
              : "此预览只演示侧边栏；不会更改你的工作台数据。"}
          </p>
          <p style={{ color: "var(--fg-2)", lineHeight: 1.8 }}>
            试试切换页面、置顶会话，或收起侧栏。窄屏下可打开会话抽屉。
          </p>
          <button
            className="btn"
            id="demo-open"
            onClick={toggleWorkspaceSidebar}
          >
            切换侧栏
          </button>
        </div>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Preview />);
const wait = () => new Promise((r) => setTimeout(r, 50));
const el = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const all = (s: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(s));
const click = async (s: string) => {
  const t = el(s);
  if (!t) throw Error("missing " + s);
  t.click();
  await wait();
};
const check = (b: unknown, msg: string) => {
  if (!b) throw Error(msg);
};
async function test() {
  await wait();
  const mobile = innerWidth <= 820;
  if (mobile) {
    check(
      all(".sn-tabs .sn-link").length === 5 && !el(".sn-project-area"),
      "mobile tab layout",
    );
    await click("#demo-open");
    check(el<HTMLDialogElement>(".sn-drawer").open, "drawer not modal");
  } else {
    check(
      all(".sn-shell").length === 1 &&
        !el(".rail") &&
        all(".sn-project-area").length === 1,
      "must have one integrated sidebar",
    );
    check(
      el(".sn-link .sn-text").getBoundingClientRect().width > 0,
      "missing route labels",
    );
    const w = el(".sn-shell").offsetWidth;
    el(".sn-resize").dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    await wait();
    check(el(".sn-shell").offsetWidth === w + 12, "keyboard resize");
  }
  const row = all(".cs-thread").find((e) =>
    e.textContent!.includes("梳理项目入口"),
  )!;
  row.querySelector<HTMLButtonElement>(".sn-pin")!.click();
  await wait();
  check(
    all(".cs-history section").some(
      (e) =>
        e.querySelector("h3")!.textContent!.includes("已置顶") &&
        e.textContent!.includes("梳理项目入口"),
    ),
    "pin missing",
  );
  if (mobile) {
    await click(".cs-delete");
    check(el<HTMLDialogElement>(".sn-confirm").open, "nested confirm");
    await click(".sn-confirm footer button");
    check(el<HTMLDialogElement>(".sn-drawer").open, "cancel closed drawer");
    await click(".sn-drawer .sn-collapse");
    check(!el(".sn-drawer"), "drawer close");
    await click("#demo-open");
    await click(".cs-thread-open");
    check(!el(".sn-drawer"), "session did not close drawer");
  } else {
    await click(".sn-collapse");
    check(
      el(".sn-shell").offsetWidth <= 56 && !el(".sn-project-area"),
      "collapse",
    );
    await click(".sn-expand");
    check(el(".sn-pin[aria-pressed=true]"), "pin lost on remount");
    await click(".sn-link[data-page=providers]");
    let proceed: (() => void) | undefined;
    const off = guardViewExit("providers", (go) => {
      proceed = go;
    });
    const before = store.getState().currentSessionId;
    await click(".cs-thread-open");
    check(
      store.getState().view === "providers" &&
        store.getState().currentSessionId === before,
      "navigation guard bypass",
    );
    check(proceed, "guard not reached");
    proceed!();
    await wait();
    check(
      store.getState().view === "workbench" &&
        store.getState().currentSessionId === "b",
      "session change after confirmation",
    );
    off();
  }
  return "PASS " + innerWidth + "x" + innerHeight;
}
if (location.search.includes("test"))
  test()
    .then((x) => parent.postMessage(x, location.origin))
    .catch((e) => parent.postMessage("FAIL: " + e.message, location.origin));
else if (innerWidth <= 820) store.getState().setWorkspaceDrawer(true);
