import React from "react";
import { createRoot } from "react-dom/client";
import { ProvidersView } from "../../src/views/ProvidersView";
import { Rail } from "../../src/components/Rail";
import { useAppStore as store } from "../../src/lib/store";
import { saveRemoteConfig } from "../../src/lib/bridge";
import type {
  Provider,
  ProviderInput,
  ProviderTestResult,
} from "../../src/lib/types";
import "../../src/styles.css";

const provider = (
  id: string,
  name: string,
  protocol: string,
  template = false,
): Provider => ({
  id,
  name,
  category: "chat",
  gatewayProtocols: [],
  protocol,
  baseUrl: "http://127.0.0.1:11434",
  hasKey: false,
  models: [],
  headers: {},
  params: {},
  timeoutSecs: 120,
  stream: true,
  enabled: true,
  isTemplate: template,
  createdAt: "",
  updatedAt: "",
});
let db = [
  provider("a", "本地开发", "ollama"),
  provider("b", "团队网关", "openai_chat"),
  provider("tpl", "Gemini", "gemini", true),
];
let finish: (value: ProviderTestResult) => void;
let duplicateCalls = 0,
  createCalls = 0,
  saves = 0,
  tests = 0;
const requests: string[] = [];
const assert = (v: unknown, msg: string) => {
  if (!v) throw Error(msg);
};
const ok = (data: unknown) =>
  new Response(JSON.stringify({ ok: true, data }), {
    headers: { "content-type": "application/json" },
  });
// Test the same RPC envelope and key names used by the paired phone. No requests
// leave this fixture and no production desktop or credentials are needed.
saveRemoteConfig({ base: location.origin, token: "fixture-session" });
window.fetch = async (url, options) => {
  assert(
    url === location.origin + "/api/rpc" && options?.method === "POST",
    "unexpected transport",
  );
  assert(
    new Headers(options.headers).get("authorization") ===
      "Bearer fixture-session",
    "missing session credential",
  );
  const { cmd, args } = JSON.parse(String(options.body));
  requests.push(cmd);
  switch (cmd) {
    case "provider_list":
      return ok(db);
    case "provider_model_endpoints":
      if (args.model) {
        assert(
          args.providerId === "custom" && args.model === "claude-gateway-demo",
          "preview provider/model changed",
        );
        return ok([
          {
            model: args.model,
            protocol: "anthropic",
            selection: "recommended",
            reason: "declared_family",
            requestPath: "messages",
            probeProtocols: ["anthropic", "openai_chat"],
          },
        ]);
      }
      return ok([]);
    case "provider_duplicate": {
      duplicateCalls++;
      assert(args.providerId === "tpl", "wrong template");
      const copy = {
        ...db.find((p) => p.id === args.providerId)!,
        id: "copy",
        isTemplate: false,
      };
      db = [...db, copy];
      return ok(copy);
    }
    case "provider_create":
    case "provider_update": {
      const input = args.input as ProviderInput;
      const { apiKey, clearApiKey, ...rest } = input;
      const old = db.find((p) => p.id === input.id);
      if (cmd === "provider_create") createCalls++;
      else saves++;
      const saved = {
        ...(old ?? provider("custom", input.name, input.protocol)),
        ...rest,
        hasKey: clearApiKey ? false : !!apiKey || !!old?.hasKey,
      };
      db = [...db.filter((p) => p.id !== saved.id), saved];
      return ok(saved);
    }
    case "provider_test": {
      tests++;
      assert(
        Object.keys(args).join(",") === "providerId",
        "probe should receive only providerId",
      );
      if (tests === 1) {
        const res = await new Promise<ProviderTestResult>((r) => {
          finish = r;
        });
        return ok(res);
      }
      return ok(
        tests === 2
          ? {
              ok: false,
              httpStatus: 401,
              message: "fixture-sensitive-upstream-body",
              latencyMs: 35,
              models: null,
            }
          : {
              ok: true,
              discoveredCount: 0,
              models: [],
              latencyMs: 12,
              message: "目录为空",
            },
      );
    }
    default:
      throw Error("unexpected RPC " + cmd);
  }
};
store.setState({ providers: db, view: "providers" });
document.documentElement.dataset.theme = innerWidth <= 820 ? "light" : "dark";
function Shell() {
  const v = store((s) => s.view);
  return (
    <div className="app-shell">
      <Rail />
      <div className="app-body">
        {v === "providers" ? (
          <ProvidersView />
        ) : (
          <main id="destination">{v}</main>
        )}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Shell />);
const el = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const all = (s: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(s));
const wait = () => new Promise((r) => setTimeout(r, 65));
const click = async (s: string, text?: string) => {
  const x = text ? all(s).find((b) => b.textContent!.includes(text)) : el(s);
  assert(x, "missing " + (text || s));
  x!.click();
  await wait();
};
const input = async (s: string, v: string) => {
  const x = el(s);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(x), "value")!.set!.call(
    x,
    v,
  );
  x.dispatchEvent(new Event("input", { bubbles: true }));
  await wait();
};
const mobile = () => innerWidth <= 820;
async function library() {
  if (mobile() && el(".pr-view")?.dataset.pane === "editor")
    await click(".pr-mobile-nav button");
}
async function open(name: string) {
  await library();
  await click(".pr-librow", name);
}
async function test() {
  await wait();
  await open("本地开发");
  await click(".pr-actions button", "读取模型目录");
  await open("团队网关");
  finish({
    ok: true,
    message: "late result",
    discoveredCount: 0,
    latencyMs: 400,
    models: [],
  });
  await wait();
  assert(
    !el(".pr-feedback") && el(".pr-identity h2").textContent === "团队网关",
    "late response painted into another editor",
  );
  await input("#pr-name", "工作连接");
  await library();
  await click(".pr-librow", "本地开发");
  assert(el("dialog[open]"), "missing discard prompt");
  await click("dialog button", "继续编辑");
  if (mobile()) await click(".pr-librow", "团队网关");
  assert(
    el<HTMLInputElement>("#pr-name").value === "工作连接",
    "cancel lost draft",
  );
  store.getState().setView("workbench");
  await wait();
  assert(
    el("dialog[open]") && store.getState().view === "providers",
    "rail bypassed guard",
  );
  await click("dialog button", "继续编辑");
  await click(".pr-editor-nav button", "高级参数");
  await input("#pr-headers", "not json");
  await click(".pr-actions button", "保存配置");
  assert(
    el("[role=alert]") &&
      document.activeElement?.id === "pr-headers" &&
      saves === 0,
    "invalid JSON; pane=" +
      el(".pr-view").dataset.pane +
      " focus=" +
      document.activeElement?.tagName +
      ":" +
      document.activeElement?.className +
      ":" +
      document.activeElement?.id +
      " saves=" +
      saves +
      " alert=" +
      el("[role=alert]")?.textContent,
  );
  await input("#pr-headers", "{}");
  await click(".pr-actions button", "保存配置");
  assert(saves === 1 && !el("[role=alert]"), "save failed");
  await click(".pr-actions button", "读取模型目录");
  assert(
    el(".pr-feedback").textContent!.includes("401") &&
      !document.body.textContent!.includes("fixture-sensitive-upstream-body"),
    "unsafe or missing diagnostic",
  );
  await click(".pr-fix");
  assert(document.activeElement?.id === "pr-key", "401 recovery focus");
  await input("#pr-key", "fixture-key-not-real");
  await click(".pr-actions button", "保存配置");
  assert(
    !el<HTMLInputElement>("#pr-key").value &&
      !JSON.stringify(localStorage).includes("fixture-key-not-real"),
    "credential retained",
  );
  await click(".pr-actions button", "读取模型目录");
  assert(
    el(".pr-feedback").textContent!.includes("手动添加") && tests === 3,
    "empty catalog misclassified",
  );
  await library();
  await click(".pr-segment button", "模板");
  await input(".pr-search input", "gEmInI");
  await click(".pr-librow", "Gemini");
  await click(".provider-detail button", "使用模板创建供应商");
  assert(
    duplicateCalls === 1 && el(".pr-identity h2").textContent === "Gemini",
    "template copy failed",
  );
  await click(".page-head-actions button", "新增供应商");
  await click(".pr-actions button", "保存配置");
  assert(
    createCalls === 0 && document.activeElement?.id === "pr-name",
    "blank form submitted",
  );
  await input("#pr-name", "自定义");
  await click(".pr-actions button", "保存配置");
  assert(createCalls === 1, "failed to save new configuration");
  await click(".pr-actions button", "读取模型目录");
  assert(
    tests === 3 && document.activeElement?.id === "pr-base",
    "missing URL reached network",
  );
  await input("#pr-base", "gateway.example");
  await click('.gateway-policy [role="switch"]');
  await click(".gateway-options label", "Anthropic Messages");
  await click(".pr-actions button", "保存配置");
  assert(
    db.find((p) => p.id === "custom")?.gatewayProtocols?.includes("anthropic"),
    "gateway contract not saved",
  );
  await click(".gateway-policy summary");
  await input(".gateway-preview input", "claude-gateway-demo");
  const before = requests.length;
  await click(".gateway-preview button");
  assert(
    requests.slice(before).join(",") === "provider_model_endpoints",
    "preview sent a probe",
  );
  assert(
    el(".gateway-evidence").textContent!.includes("POST /messages"),
    "preview did not show the actual path",
  );
  await click(".pr-actions button", "读取模型目录");
  assert(!requests.includes("provider_detect_model"), "automatic paid probe");
  const foot = el(".pr-dock").getBoundingClientRect();
  assert(
    foot.right <= innerWidth + 1 &&
      foot.bottom <= innerHeight + 1 &&
      foot.top >= 0,
    "action bar clipped",
  );
  assert(
    el(".provider-detail").scrollWidth <=
      el(".provider-detail").clientWidth + 1,
    "horizontal form overflow",
  );
  await click(".pr-actions button", "返回工作台");
  assert(store.getState().view === "workbench", "return did not navigate");
  return "PASS " + innerWidth + "x" + innerHeight;
}
if (location.search.includes("test"))
  test()
    .then((v) => parent.postMessage(v, location.origin))
    .catch((e) => parent.postMessage("FAIL: " + e.message, location.origin));
else if (mobile()) setTimeout(() => el(".pr-librow")?.click(), 80);
