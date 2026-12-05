import React from "react";
import { createRoot } from "react-dom/client";
import { Rail } from "../../src/components/Rail";
import { ExtensionsView } from "../../src/views/ExtensionsView";
import { api } from "../../src/lib/api";
import { useAppStore as store } from "../../src/lib/store";
import { applyTheme, applyPalette } from "../../src/lib/theme";
import type {
  Skill,
  McpServer,
  InstalledPlugin,
  ToolInfo,
  McpTool,
  ExtensionPreview,
} from "../../src/lib/types";
import "../../src/styles.css";
const skill = (
  id: string,
  name: string,
  description: string,
  enabled: boolean,
  pluginId?: string,
): Skill => ({
  id,
  name,
  description,
  enabled,
  pluginId,
  source: "user",
  path: `D:/Basalt/skills/${id}/SKILL.md`,
  createdAt: "",
  updatedAt: "",
});
let skills = [
  skill(
    "notes",
    "release-notes",
    "整理变更记录，生成发布说明前的检查清单。",
    true,
    "base",
  ),
  skill(
    "design",
    "interface-review",
    "核对界面层级、键盘焦点和窄屏布局。",
    false,
  ),
  skill("tests", "test-checklist", "按行为整理测试覆盖和边界条件。", true),
];
const server = (id: string, name: string, pluginId?: string): McpServer => ({
  id,
  name,
  pluginId,
  transport: "http",
  url: "https://docs.example/rpc?token=fixture-secret",
  args: [],
  env: {},
  command: "",
  headers: {},
  enabled: id === "local",
  autoApprove: false,
  status: "idle",
  lastError: null,
  createdAt: "",
  updatedAt: "",
});
let servers = [server("local", "本地文档", "base")];
let plugins: InstalledPlugin[] = [
  {
    id: "base",
    name: "文档工作流",
    version: "1.1",
    description: "团队文档的说明和工具配置。",
    path: "D:/Basalt/plugins/base",
    skills: 1,
    mcpServers: 1,
    createdAt: "",
  },
];
let fails = false,
  installed = 0,
  refreshes = 0,
  calls = 0,
  okHash = true;
const preview = (kind: "skill" | "plugin"): ExtensionPreview => ({
  kind,
  name: kind === "skill" ? "test-checklist" : "设计交付包",
  description: "复核工作流说明与组件配置。",
  version: "1.0",
  digest: "reviewed-hash",
  instructions:
    kind === "skill" ? "# Checklist\n1. Review the changed files." : null,
  truncated: false,
  skills: kind === "plugin" ? ["layout-check"] : [],
  servers:
    kind === "plugin"
      ? [
          {
            name: "layout-docs",
            transport: "http",
            target: "https://docs.example",
            requestedAutoApprove: true,
          },
        ]
      : [],
});
api.skillList = async () => structuredClone(skills);
api.pluginList = async () => {
  if (fails) throw Error("fixture unavailable");
  return structuredClone(plugins);
};
api.mcpServerList = async () => structuredClone(servers);
api.toolRegistry = async () =>
  [
    {
      name: "read_file",
      source: "builtin",
      readonly: true,
      description: "读取授权项目内的文本文件。",
      requiresApproval: false,
    },
    ...(skills.some((s) => s.enabled)
      ? [
          {
            name: "read_skill",
            source: "skill",
            readonly: true,
            description: "读取已启用 Skill 的说明。",
            requiresApproval: false,
          },
        ]
      : []),
  ] as ToolInfo[];
api.skillInspect = async (id) => ({
  ...preview("skill"),
  name: skills.find((s) => s.id === id)!.name,
});
api.skillSetEnabled = async (id, enabled) => {
  const s = skills.find((s) => s.id === id)!;
  s.enabled = enabled;
  return { ...s };
};
api.browseDirectories = async () => ({
  path: "D:/fixture/sample",
  parent: null,
  home: "D:/fixture/sample",
  entries: [],
});
api.extensionPreview = async (kind) => preview(kind);
api.pluginInstall = async (path, expected) => {
  if (path !== "D:/fixture/sample" || expected !== "reviewed-hash")
    throw Error("missing reviewed manifest");
  if (!okHash) throw Error("清单自预览后已改变，请重新选择并核对");
  installed++;
  const p = { ...plugins[0], id: "imported", name: "设计交付包" };
  plugins = [...plugins, p];
  skills = [
    ...skills,
    skill("imported-skill", "layout-check", "布局检查。", false, p.id),
  ];
  servers = [...servers, server("new-server", "layout-docs", p.id)];
  return p;
};
const tool = (name: string): McpTool => ({
  serverId: "local",
  serverName: "本地文档",
  name,
  toolName: name,
  description: "本地目录说明。",
  inputSchema: { type: "object" },
  readonly: true,
  refreshedAt: "",
});
let toolRows = [tool("list_docs")];
api.mcpToolList = async () => toolRows;
api.mcpServerRefresh = async () => {
  refreshes++;
  return toolRows;
};
api.mcpToolCall = async () => {
  calls++;
  return { data: {}, summary: "ok" };
};
api.mcpServerSave = async (input) => {
  if (!input.name) throw Error("no name");
  toolRows = [tool("new_doc")];
  return servers[0];
};
store.setState({
  view: "extensions",
  appVersion: "0.3.1",
  dataDir: "D:/Basalt",
});
applyTheme(location.search.includes("daylight") || innerWidth < 700 ? "light" : "dark");
applyPalette(!location.search.includes("daylight") && innerWidth < 700 ? "ocean" : "basalt");
createRoot(document.getElementById("root")!).render(
  <div className="app-shell">
    <Rail />
    <div className="app-body">
      <ExtensionsView />
    </div>
  </div>,
);
const wait = () => new Promise((r) => setTimeout(r, 65));
const el = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const all = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const check = (v: unknown, m: string) => {
  if (!v) throw Error(m);
};
async function click(s: string, text?: string) {
  const e = text ? all(s).find((x) => x.textContent!.includes(text)) : el(s);
  check(e, "missing " + (text || s));
  e!.click();
  await wait();
}
async function input(s: string, v: string) {
  const e = el(s);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value")!.set!.call(
    e,
    v,
  );
  e.dispatchEvent(
    new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true }),
  );
  await wait();
}
const tab = (text: string) => click(".xh-nav button", text);
async function startImport() {
  await click(".xh-heading button", "安装插件");
  await click(".modal-foot button", "选择此目录");
  check(
    el("dialog[open]")?.textContent!.includes("安装预览"),
    "missing preflight",
  );
}
async function test() {
  await wait();
  await input(".xh-search input", "INTERFACE");
  check(all(".ext-card").length === 1, "skill search");
  await click(".ext-card button", "阅读说明");
  check(
    el(".xh-dialog-body pre").textContent!.includes(
      "Review the changed files.",
    ),
    "disabled skill preview",
  );
  await click(".xh-dialog footer button", "关闭");
  await input(".xh-search input", "");
  await input(".xh-filter", "disabled");
  check(all(".ext-card").length === 1, "disabled filter");
  await click(".ext-card [role=switch]");
  check(
    el(".xh-empty").textContent!.includes("没有匹配项"),
    "toggle did not update filtered catalog",
  );
  await tab("插件包");
  await startImport();
  check(
    installed === 0 &&
      !document.body.textContent!.includes("fixture-secret") &&
      el(".xh-dialog").textContent!.includes("不会应用"),
    "preview installed or exposed secrets",
  );
  await click(".xh-dialog footer button", "取消");
  check(installed === 0, "cancel installed");
  await startImport();
  okHash = false;
  await click(".xh-dialog footer button", "安装为停用");
  check(
    !!el(".xh-dialog [role=alert]") && installed === 0,
    "digest mismatch ignored",
  );
  await click(".xh-dialog footer button", "取消");
  okHash = true;
  await startImport();
  await click(".xh-dialog footer button", "安装为停用");
  check(
    installed === 1 && refreshes === 0 && calls === 0,
    "install started MCP",
  );
  const pack = all(".ext-card").find((x) =>
    x.textContent!.includes("设计交付包"),
  )!;
  pack.querySelector<HTMLButtonElement>(".xh-owned")!.click();
  await wait();
  check(
    all(".ext-card").length === 1 &&
      el(".ext-card").textContent!.includes("layout-check") &&
      el(".ext-card [role=switch]").getAttribute("aria-checked") === "false",
    "package owner routing",
  );
  await tab("MCP");
  await click(".ext-expand", "本地文档");
  check(
    el(".ext-tool-list").textContent!.includes("list_docs") &&
      !document.body.textContent!.includes("fixture-secret"),
    "cache display or secret leak",
  );
  await click('[aria-label="编辑服务器"]');
  await click(".xh-dialog footer button", "保存");
  await click(".ext-expand", "本地文档");
  check(
    el(".ext-tool-list").textContent!.includes("new_doc") &&
      !el(".ext-tool-list").textContent!.includes("list_docs"),
    "old schema after save",
  );
  check(!refreshes && !calls, "browse made a live tool call");
  await click(".ext-tool button", "测试");
  check(!calls && !!el("dialog[open] textarea"), "opening the test dialog executed an action");
  await input(".xh-dialog textarea", "[]");
  await click(".xh-dialog footer button", "运行调用");
  check(!calls && !!el(".xh-dialog .ext-error"), "invalid arguments reached the mock service");
  await input(".xh-dialog textarea", "{}");
  await click(".xh-dialog footer button", "运行调用");
  check(calls === 1 && !!el(".ext-test-result"), "explicit test call should run exactly once");
  await click(".xh-dialog footer button", "关闭");
  await tab("工具注册表");
  await input(".xh-filter", "skill");
  check(
    all(".ext-tool-row").length === 1 &&
      el(".ext-tool-row").textContent!.includes("read_skill"),
    "registry source filter",
  );
  fails = true;
  await click(".xh-top button", "刷新");
  await tab("插件包");
  check(!!el(".xh-main [role=alert]"), "failed catalog masquerades as empty");
  await tab("Skills");
  check(all(".ext-card").length === 4, "independent catalog failed");
  const panel = el(".xh-main");
  check(
    panel.scrollWidth <= panel.clientWidth + 1 &&
      el(".xh-top").getBoundingClientRect().right <= innerWidth + 1,
    "mobile overflow",
  );
  return "PASS " + innerWidth + "x" + innerHeight;
}
if (location.search.includes("test"))
  test()
    .then((v) => parent.postMessage(v, location.origin))
    .catch((e) => parent.postMessage("FAIL: " + e.message, location.origin));

// Screenshot the actual installation dialog, without confirming or writing anything.
if (location.search.includes("package-review")) {
  void (async () => {
    await wait();
    await tab("插件包");
    await startImport();
  })();
}
