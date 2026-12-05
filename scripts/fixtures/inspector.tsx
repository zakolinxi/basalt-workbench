import { createRoot } from "react-dom/client";
import { Workbench } from "../../src/views/Workbench";
import { Rail } from "../../src/components/Rail";
import { applyTheme, applyPalette } from "../../src/lib/theme";
import { api } from "../../src/lib/api";
import { useAppStore as store } from "../../src/lib/store";
import type {
  Change,
  Project,
  Session,
  SubagentRun,
  Task,

  TaskDetail,
} from "../../src/lib/types";
import "../../src/styles.css";

const time = "2026-12-05T08:00:00Z";
const project = {
  id: "p",
  name: "Basalt",
  path: "D:/work/basalt",
  createdAt: time,
  lastOpenedAt: time,
} as Project;
const session = {
  id: "s",
  projectId: "p",
  title: "整理发布检查清单",
  mode: "agent",
  createdAt: time,
  updatedAt: time,
} as Session;
const task: Task = {
  id: "t",
  projectId: "p",
  sessionId: "s",
  title: "发布前检查",
  goal: "检查布局和文档",
  status: "running",
  model: "Workspace",
  providerId: "fixture",
  createdAt: time,
  updatedAt: time,
  plan: [
    { title: "整理本次变更", status: "done" },
    { title: "核对版本号", status: "completed" },
    { title: "补齐变更说明", status: "pending" },
    {
      title: "检查窄屏布局",
      status: "in_progress",
      detail: "核对抽屉宽度和底部操作区。",
    },
    { title: "复核说明文档", status: "pending" },
    { title: "生成发布摘要", status: "pending" },
  ],
};
const older: Task = {
  ...task,
  id: "older",
  title: "前一次检查",
  status: "completed",
  plan: [{ title: "未收到完成记录", status: "pending" }],
};
const run = (
  id: string,
  status: string,
  goal: string,
  role: string,
): SubagentRun => ({
  id,
  taskId: "t",
  role,
  task: goal,
  model: "Workspace",
  providerId: "fixture",
  status,
  report: status === "completed" ? "已检查桌面布局。" : null,
  error: status === "failed" ? "未找到归档目录。" : null,
  rounds: 2,
  toolCalls: 3,
  createdAt: time,
  updatedAt: time,
});
const rows = [
  run("a", "completed", "复核桌面端的导航与键盘焦点", "reviewer"),
  run("b", "running", "检查手机布局和点击区域", "researcher"),
  run("c", "failed", "核对发布归档中的文件", "reviewer"),
];
const detail: TaskDetail = {
  task,
  events: [],
  subagents: rows,
  toolCalls: [],
  changes: [],
};
const change = {
  id: "c",
  taskId: "t",
  projectId: "p",
  path: "docs/release.md",
  status: "pending",
} as Change;
const mobile = innerWidth <= 820;
const showAgents =
  location.search.includes("agents") ||
  (mobile && !location.search.includes("test"));
api.runMetrics = api.usageStats = api.contextUsage = async () => null;
api.changeList = async ({ taskId }) => (taskId === "t" ? [change] : []);
api.taskGet = async (id) =>
  id === "t" ? detail : { ...detail, task: older, subagents: [], events: [] };
api.changeDiff = async () => ({
  path: change.path,
  oldText: "旧说明",
  newText: "已复核布局",
  oldLabel: "旧版本",
  newLabel: "新版本",
  binary: false,
  truncated: false,
  source: "task",
});
store.setState({
  view: "workbench",
  projects: [project],
  sessions: [session],
  currentProjectId: "p",
  currentSessionId: "s",
  activeTaskId: "t",
  tasks: [task, older],
  taskDetails: { t: detail },
  changes: [change],
  messages: [
    {
      id: "m",
      sessionId: "s",
      role: "user",
      content: "请整理发布检查清单，让子代理分别复核桌面和手机布局。",
      attachments: [],
      createdAt: time,
    },
    {
      id: "r",
      sessionId: "s",
      role: "assistant",
      model: "Workspace",
      content: "版本号已经核对。正在检查窄屏布局，归档目录还有一项需要复核。",
      attachments: [],
      createdAt: time,
    },
  ],
  layout: {
    ...store.getState().layout,
    sidebarCollapsed: mobile,
    terminalCollapsed: true,
    rightWidth: 386,
    rightCollapsed: false,
  },
  rightTab: "plan",
});
applyTheme(showAgents && !mobile ? "dark" : "light");
applyPalette("basalt");
createRoot(document.getElementById("root")!, {
  onUncaughtError: (e) => parent.postMessage("FAIL " + e, location.origin),
}).render(
  <div className="app-shell">
    <Rail />
    <main className="app-body">
      <Workbench />
    </main>
  </div>,
);
const wait = () => new Promise((r) => setTimeout(r, 55));
const q = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const check = (v: unknown, msg: string) => {
  if (!v) throw Error(msg);
};
async function click(s: string) {
  check(q(s), "missing " + s);
  q(s).click();
  await wait();
}
async function test() {
  await wait();
  check(
    q<HTMLProgressElement>(".wi-progress progress").value === 2,
    "incorrect done count",
  );
  check(
    q(".wi-steps li").textContent!.includes("检查窄屏布局"),
    "current step hidden behind first three",
  );
  await click(".wi-completed summary");
  check(
    q<HTMLDetailsElement>(".wi-completed").open,
    "completed steps inaccessible",
  );
  const order = q<HTMLSelectElement>('[aria-label="待办排列方式"]');
  order.value = "sequence";
  order.dispatchEvent(new Event("change", { bubbles: true }));
  await wait();
  check(
    document.querySelectorAll(".wi-steps li").length === 6 &&
      q(".wi-steps li").textContent!.includes("整理本次变更"),
    "original plan order",
  );
  q("#wi-tab-plan").dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
  );
  await wait();
  check(
    q("#wi-tab-changes").getAttribute("aria-selected") === "true" &&
      document.activeElement === q("#wi-tab-changes"),
    "keyboard tab navigation",
  );
  await click("#wi-tab-plan");
  check(q(".wi-agent").dataset.state === "failed", "attention order");
  await click('.wi-agent[data-state="running"] summary');
  store.getState().onTaskEvent({
    taskId: "t",
    type: "SubagentCompleted",
    at: time,
    payload: {
      runId: "b",
      status: "completed",
      report: "实时完成报告",
      rounds: 4,
      toolCalls: 6,
    },
  });
  await wait();
  check(
    q(".wi-agent[open]").textContent!.includes("实时完成报告") &&
      q(".wi-agent[open]").textContent!.includes("6 次工具调用"),
    "open report did not update",
  );
  const sel = q<HTMLSelectElement>(".wi-task select");
  sel.value = "older";
  sel.dispatchEvent(new Event("change", { bubbles: true }));
  await wait();
  check(
    !q(".wi-agent") && !q(".wi-content").textContent!.includes("实时完成报告"),
    "history leaked into another task",
  );
  await click("#wi-tab-plan");
  check(
    q<HTMLProgressElement>(".wi-progress progress").value === 0,
    "ended task falsely completed steps",
  );
  const back = q<HTMLSelectElement>(".wi-task select");
  back.value = "t";
  back.dispatchEvent(new Event("change", { bubbles: true }));
  await wait();
  await click("#wi-tab-changes");
  await click(".change-row");
  check(
    q("#wi-tab-diff").getAttribute("aria-selected") === "true" &&
      q(".wi-content").textContent!.includes("已复核布局"),
    "change to diff navigation",
  );
  await click("#wi-tab-code");
  check(!!q(".code-placeholder"), "code pane missing");
  await click("#wi-tab-plan");
  const rect = q(".wi-panel").getBoundingClientRect();
  check(rect.right <= innerWidth + 1 && rect.left >= 0, "drawer overflow");
  store.setState({ currentSessionId: "another" });
  await wait();
  check(
    q(".wi-content").textContent!.includes("当前会话还没有任务"),
    "task crossed chat boundary",
  );
  await click(".wi-head .icon-btn");
  check(!q(".wi-panel"), "collapse");
  await click('[aria-controls="workbench-inspector"]');
  check(!!q(".wi-panel"), "reopen");
  return "PASS " + innerWidth + "x" + innerHeight;
}
if (location.search.includes("test"))
  test()
    .then((s) => parent.postMessage(s, location.origin))
    .catch((e) => parent.postMessage("FAIL " + e.message, location.origin));
else if (showAgents)
  wait().then(() => q('.wi-agent[data-state="failed"] summary')?.click());
