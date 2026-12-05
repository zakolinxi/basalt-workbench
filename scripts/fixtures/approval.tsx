import { createRoot } from "react-dom/client";
import { ApprovalPanel } from "../../src/components/ApprovalPanel";
import { MessageItem, StreamingItem } from "../../src/components/MessageItem";
import { applyPalette, applyTheme } from "../../src/lib/theme";
import { api } from "../../src/lib/api";
import { useAppStore as store } from "../../src/lib/store";
import type { ApprovalRequest, ThemePalette } from "../../src/lib/types";
import "../../src/styles.css";
import "../../src/components/conversation.css";
const req = (
  id: string,
  name: string,
  args: Record<string, unknown>,
  reason: string,
): ApprovalRequest => ({
  callId: id,
  toolCallId: id,
  taskId: "t",
  name,
  args,
  reason,
});
const edit = req(
  "edit",
  "write_file",
  {
    path: "tests/settings.test.ts",
    content:
      'it("保留未保存的修改", async () => {\n  await expect(saveSettings()).rejects.toThrow();\n  expect(draft.theme).toBe("light");\n});',
  },
  "将在当前项目写入测试文件。",
);
const run = req(
  "run",
  "run_command",
  { cwd: ".", command: "npm run test" },
  "需要执行项目定义的测试脚本。",
);
store.setState({ pendingApprovals: [edit, run] });
const calls: Array<[string, boolean]> = [];
let finish: (value: boolean) => void;
api.resolveApproval = (id, flag) => {
  calls.push([id, flag]);
  if (calls.length === 1) return new Promise((r) => (finish = r));
  if (calls.length === 2) return Promise.reject(Error("offline fixture"));
  return Promise.resolve(false);
};
const isTest = location.search.includes("test"),
  mobile = innerWidth < 700;
applyTheme(mobile ? "light" : "dark");
applyPalette(mobile ? "ocean" : "iris");
function Preview() {
  const requests = store((s) => s.pendingApprovals);
  return (
    <div className="app-shell">
      <div className="app-body">
        <div
          className="chat-col agent-conversation"
          style={{ padding: "clamp(12px,4vw,56px)" }}
        >
          <div style={{ margin: "auto", width: "100%", maxWidth: 820 }}>
            <div className="messages" style={{ padding: "0 0 30px" }}>
              <MessageItem
                message={{
                  id: "m",
                  sessionId: "s",
                  createdAt: new Date().toISOString(),
                  kind: "text",
                  model: "workspace",
                  role: "assistant",
                  attachments: [],
                  content:
                    "我会先为保存失败后的草稿恢复补充测试。请确认下面的文件修改。",
                }}
              />
              {isTest && (
                <StreamingItem model="workspace" text="正在准备变更。" />
              )}
            </div>
            <ApprovalPanel requests={requests} tasks={[]} />
          </div>
        </div>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Preview />);
const wait = () => new Promise((r) => setTimeout(r, 60));
const get = <T extends HTMLElement = HTMLElement>(q: string) =>
  document.querySelector<T>(q)!;
const check = (v: unknown, msg: string) => {
  if (!v) throw Error(msg);
};
const canvas = document.createElement("canvas"),
  cx = canvas.getContext("2d", { willReadFrequently: true })!;
function luminance(v: string) {
  cx.clearRect(0, 0, 1, 1);
  cx.fillStyle = v;
  cx.fillRect(0, 0, 1, 1);
  const p = [...cx.getImageData(0, 0, 1, 1).data]
    .slice(0, 3)
    .map((n) => n / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
}
function contrast(ink: Element, surface: Element) {
  const a = luminance(getComputedStyle(ink).color),
    b = luminance(getComputedStyle(surface).backgroundColor);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
async function test() {
  await wait();
  const colors: ThemePalette[] = [
    "basalt",
    "forest",
    "mint",
    "honey",
    "parchment",
    "iris",
    "ocean",
  ];
  const match = window.matchMedia.bind(window);
  window.matchMedia = (q) =>
    q.includes("prefers-reduced-motion")
      ? ({ ...match(q), matches: true } as MediaQueryList)
      : match(q);
  for (const theme of ["dark", "light"] as const)
    for (const palette of colors) {
      applyTheme(theme);
      applyPalette(palette);
      const allow = get(".ap-allow"),
        deny = get(".ap-deny"),
        card = get(".ap-card");
      check(
        !document.documentElement.classList.contains("color-transition"),
        "reduced motion ignored",
      );
      check(
        contrast(allow, allow) >= 4.5 &&
          contrast(deny, deny) >= 4.5 &&
          contrast(get(".ap-reason"), card) >= 4.5 &&
          contrast(get(".agent-model"), get(".chat-col")) >= 4.5,
        "insufficient contrast " + theme + " / " + palette,
      );
    }
  window.matchMedia = match;
  check(
    document.querySelectorAll(".agent-avatar svg").length === 2,
    "stream and saved identities differ",
  );
  for (const q of [".ap-allow", ".ap-deny"]) {
    const rect = get(q).getBoundingClientRect();
    check(
      rect.height >= 44 &&
        rect.width >= 44 &&
        rect.right <= innerWidth &&
        rect.left >= 0,
      "action target size or overflow",
    );
  }
  get(".ap-inspect").click();
  await wait();
  check(
    get<HTMLDialogElement>("dialog.ap-dialog").open &&
      get(".ap-dialog").textContent!.includes("tests/settings.test.ts"),
    "missing full arguments",
  );
  check(!get(".ap-dialog .ap-allow"), "details should not approve");
  get(".ap-dialog button").click();
  await wait();
  const allow = get<HTMLButtonElement>(".ap-allow");
  allow.click();
  allow.click();
  await wait();
  check(
    get<HTMLButtonElement>(".ap-deny").disabled && calls.length === 1,
    "duplicate or conflicting approval",
  );
  finish(true);
  await wait();
  check(
    !get(".ap-allow") && get(".ap-receipt"),
    "deciding one request must not arm the next",
  );
  get(".ap-receipt button").click();
  await wait();
  check(
    get(".ap-preview").textContent === "npm run test",
    "wrong next request",
  );
  get(".ap-deny").click();
  await wait();
  check(
    get("[role=alert]") &&
      get(".ap-deny") &&
      store.getState().pendingApprovals.length === 1,
    "failed decision lost",
  );
  get(".ap-deny").click();
  await wait();
  check(
    store.getState().pendingApprovals.length === 0 &&
      store.getState().toasts.at(-1)?.title === "请求已失效",
    "expired reported as success",
  );
  check(
    JSON.stringify(calls) ===
      JSON.stringify([
        ["edit", true],
        ["run", false],
        ["run", false],
      ]),
    "wrong RPC decision",
  );
  return "PASS " + innerWidth + "x" + innerHeight;
}
if (isTest)
  test()
    .then((r) => parent.postMessage(r, location.origin))
    .catch((e) => parent.postMessage("FAIL: " + e.message, location.origin));
