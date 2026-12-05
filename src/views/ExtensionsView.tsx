import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isRemote } from "../lib/bridge";
import { pickPaths } from "../lib/platform";
import { requestDirectory } from "../components/DirectoryPicker";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Loader2,
  Package,
  Play,
  Plug,
  Plus,
  Puzzle,
  RefreshCw,
  BookOpen,
  Search,
  X,
  Server,
  ShieldCheck,
  Trash2,
  Wrench,
} from "lucide-react";
import clsx from "clsx";
import { api, errorMessage } from "../lib/api";
import { useAppStore } from "../lib/store";
import type {
  InstalledPlugin,
  McpServer,
  McpServerInput,
  McpTool,
  Skill,
  ToolInfo,
} from "../lib/types";
import {
  Badge,
  Button,
  Field,
  IconButton,
  Input,
  Switch,
  Textarea,
} from "../components/ui";
import { TitlebarDrag } from "../components/WindowControls";

import {
  extensionLists,
  serverLocation,
  serverStatus,
  tabText,
  type Tab,
  type Filter,
} from "./extensions/catalog";
import { ExtensionDialog, ConfirmRemoval } from "./extensions/Dialog";
import { PackageReview, type Review } from "./extensions/PackageReview";
import "./extensions/hub.css";

/** Native folder dialog on the desktop, desktop-side browser on the phone. */
async function chooseFolder(title: string): Promise<string | null> {
  if (isRemote()) return requestDirectory(title);
  const [path] = await pickPaths({ directory: true, multiple: false, title });
  return path ?? null;
}

const TABS: { id: Tab; icon: typeof Puzzle }[] = [
  { id: "skills", icon: Puzzle },
  { id: "mcp", icon: Plug },
  { id: "plugins", icon: Package },
  { id: "registry", icon: Wrench },
];

const SKILL_SAMPLE = `---
name: release-checklist
description: 发布 Windows 桌面应用前检查版本、构建、产物与说明。
---

# 发布检查

1. 运行完整测试。
2. 构建安装包。
3. 核对版本号与产物哈希。
`;

const PLUGIN_SAMPLE = `{
  "name": "Docs Toolkit",
  "version": "1.0.0",
  "description": "文档检索与发布工作流",
  "skills": ["skills/release-checklist"],
  "mcpServers": {
    "docs": {
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-memory"],
      "env": {},
      "enabled": false,
      "autoApprove": false
    }
  }
}`;

interface McpDraft {
  id?: string;
  name: string;
  transport: "stdio" | "http";
  command: string;
  argsText: string;
  envText: string;
  url: string;
  headersText: string;
  enabled: boolean;
  autoApprove: boolean;
}

function emptyDraft(): McpDraft {
  return {
    name: "",
    transport: "stdio",
    command: "",
    argsText: "",
    envText: "{}",
    url: "",
    headersText: "{}",
    enabled: true,
    autoApprove: false,
  };
}

function draftFromServer(server: McpServer): McpDraft {
  return {
    id: server.id,
    name: server.name,
    transport: server.transport === "http" ? "http" : "stdio",
    command: server.command,
    argsText: server.args.join("\n"),
    envText: JSON.stringify(server.env ?? {}, null, 2),
    url: server.url,
    headersText: JSON.stringify(server.headers ?? {}, null, 2),
    enabled: server.enabled,
    autoApprove: server.autoApprove,
  };
}

function parseObject(text: string, label: string): Record<string, string> {
  const raw = text.trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${label}必须是 JSON 对象`);
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(
    parsed as Record<string, unknown>,
  )) {
    if (typeof value !== "string") {
      throw new Error(`${label}的值必须全部是字符串`);
    }
    out[key] = value;
  }
  return out;
}

function sourceTone(source: string): "ok" | "warn" | "info" | undefined {
  if (source === "builtin") return "info";
  if (source === "skill") return "warn";
  if (source === "mcp") return "ok";
  return undefined;
}

function mcpStatusTone(status: string): "ok" | "warn" | "err" | undefined {
  if (status === "ready") return "ok";
  if (status === "connecting") return "warn";
  if (status === "error") return "err";
  return undefined;
}

function schemaSkeleton(
  schema: Record<string, unknown>,
): Record<string, unknown> {
  const properties = schema?.properties;
  if (
    !properties ||
    typeof properties !== "object" ||
    Array.isArray(properties)
  ) {
    return {};
  }
  const defaults = (value: unknown): unknown => {
    if (!value || typeof value !== "object") return null;
    const type = (value as Record<string, unknown>).type;
    switch (type) {
      case "string":
        return "";
      case "number":
      case "integer":
        return 0;
      case "boolean":
        return false;
      case "array":
        return [];
      case "object":
        return {};
      default:
        return null;
    }
  };
  return Object.fromEntries(
    Object.entries(properties as Record<string, unknown>).map(
      ([key, value]) => [key, defaults(value)],
    ),
  );
}

export function ExtensionsView() {
  const notify = useAppStore((state) => state.notify);
  const dataDir = useAppStore((state) => state.dataDir);

  const [tab, setTab] = useState<Tab>("skills");
  const [skills, setSkills] = useState<Skill[]>([]);
  const [servers, setServers] = useState<McpServer[]>([]);
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([]);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [toolsByServer, setToolsByServer] = useState<Record<string, McpTool[]>>(
    {},
  );
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<McpDraft | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [deleteSkill, setDeleteSkill] = useState<Skill | null>(null);
  const [deleteServer, setDeleteServer] = useState<McpServer | null>(null);
  const [deletePlugin, setDeletePlugin] = useState<InstalledPlugin | null>(
    null,
  );
  const [toolTest, setToolTest] = useState<{
    server: McpServer;
    tool: McpTool;
  } | null>(null);
  const [testArgs, setTestArgs] = useState("{}");
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState<Filter>("all"),
    [owner, setOwner] = useState<string | null>(null);
  const [failures, setFailures] = useState<Partial<Record<Tab, string>>>({}),
    [review, setReview] = useState<Review | null>(null),
    [reviewError, setReviewError] = useState<string | null>(null);
  const reviewLock = useRef(false),
    epoch = useRef(0),
    toolEpoch = useRef(0),
    testEpoch = useRef(0);
  const loadAll = useCallback(async () => {
    const ticket = ++epoch.current;
    setLoading(true);
    const results = await Promise.allSettled([
      api.skillList(),
      api.mcpServerList(),
      api.pluginList(),
      api.toolRegistry(),
    ] as const);
    if (ticket !== epoch.current) return;
    const [a, b, c, d] = results;
    if (a.status === "fulfilled") setSkills(a.value);
    if (b.status === "fulfilled") setServers(b.value);
    if (c.status === "fulfilled") setPlugins(c.value);
    if (d.status === "fulfilled") setTools(d.value);
    const errors: Partial<Record<Tab, string>> = {};
    const ids: Tab[] = ["skills", "mcp", "plugins", "registry"];
    results.forEach((r, i) => {
      if (r.status === "rejected") errors[ids[i]] = errorMessage(r.reason);
    });
    setFailures(errors);
    setLoading(false);
    toolEpoch.current++;
    setToolsByServer({});
    setExpanded({});
  }, []);
  useEffect(() => {
    void loadAll();
    return () => {
      epoch.current++;
      toolEpoch.current++;
      testEpoch.current++;
    };
  }, [loadAll]);
  const switchTab = (next: Tab, pluginId: string | null = null) => {
    setTab(next);
    setQuery("");
    setFilter("all");
    setOwner(pluginId);
  };
  const list = useMemo(
    () => extensionLists(skills, servers, plugins, tools, query, filter, owner),
    [skills, servers, plugins, tools, query, filter, owner],
  );
  const totals = {
    skills: skills.length,
    mcp: servers.length,
    plugins: plugins.length,
    registry: tools.length,
  };
  const clearFilter = () => {
    setFilter("all");
    setOwner(null);
    setQuery("");
  };
  const openPath = (path: string) =>
    void api
      .openPath(path)
      .catch((e) => notify("error", "无法打开目录", errorMessage(e)));
  const prepare = async (kind: "skill" | "plugin", skill?: Skill) => {
    if (reviewLock.current) return;
    reviewLock.current = true;
    setBusy("preview");
    setReviewError(null);
    try {
      if (skill) {
        setReview({ data: await api.skillInspect(skill.id) });
        return;
      }
      const path = await chooseFolder(
        kind === "skill"
          ? "选择包含 SKILL.md 的文件夹"
          : "选择包含 plugin.json 的插件文件夹",
      );
      if (!path) return;
      setReview({ data: await api.extensionPreview(kind, path), path });
    } catch (e) {
      notify("error", "无法预览扩展", errorMessage(e));
    } finally {
      reviewLock.current = false;
      setBusy(null);
    }
  };
  const installReviewed = async () => {
    if (!review?.path || reviewLock.current) return;
    reviewLock.current = true;
    setBusy("install");
    setReviewError(null);
    try {
      const { data, path } = review;
      if (data.kind === "skill") await api.skillInstall(path, data.digest);
      else await api.pluginInstall(path, data.digest);
      setReview(null);
      switchTab(data.kind === "skill" ? "skills" : "plugins");
      await loadAll();
      notify("success", "已安装，组件默认停用", data.name);
    } catch (e) {
      setReviewError(errorMessage(e));
    } finally {
      reviewLock.current = false;
      setBusy(null);
    }
  };
  const reloadRegistry = async () => {
    try {
      setTools(await api.toolRegistry());
      setFailures((f) => ({ ...f, registry: undefined }));
    } catch (e) {
      setFailures((f) => ({ ...f, registry: errorMessage(e) }));
    }
  };
  const toggleSkill = async (skill: Skill) => {
    setBusy(skill.id);
    try {
      const next = await api.skillSetEnabled(skill.id, !skill.enabled);
      setSkills((current) =>
        current.map((item) => (item.id === next.id ? next : item)),
      );
      await reloadRegistry();
    } catch (error) {
      notify("error", "更新 Skill 失败", errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const removeSkill = async (skill: Skill) => {
    setBusy(skill.id);
    try {
      await api.skillDelete(skill.id);
      setDeleteSkill(null);
      await loadAll();
    } catch (error) {
      notify("error", "删除 Skill 失败", errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const refreshServer = async (server: McpServer) => {
    toolEpoch.current++;
    setBusy(server.id);
    try {
      const list = await api.mcpServerRefresh(server.id);
      setToolsByServer((current) => ({ ...current, [server.id]: list }));
      setExpanded((current) => ({ ...current, [server.id]: true }));
      setServers(await api.mcpServerList());
      await reloadRegistry();
      notify(
        "success",
        "MCP 工具已刷新",
        `${server.name} · ${list.length} 个工具`,
      );
    } catch (error) {
      notify("error", "连接 MCP 失败", errorMessage(error));
      setServers(await api.mcpServerList().catch(() => servers));
    } finally {
      setBusy(null);
    }
  };

  const toggleServer = async (server: McpServer) => {
    setBusy(server.id);
    try {
      const next = await api.mcpServerSetEnabled(server.id, !server.enabled);
      setServers((current) =>
        current.map((item) => (item.id === next.id ? next : item)),
      );
      await reloadRegistry();
    } catch (error) {
      notify("error", "更新 MCP 服务器失败", errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const removeServer = async (server: McpServer) => {
    setBusy(server.id);
    try {
      await api.mcpServerDelete(server.id);
      setDeleteServer(null);
      await loadAll();
    } catch (error) {
      notify("error", "删除 MCP 服务器失败", errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const removePlugin = async (plugin: InstalledPlugin) => {
    setBusy(plugin.id);
    try {
      await api.pluginUninstall(plugin.id);
      setDeletePlugin(null);
      await loadAll();
    } catch (error) {
      notify("error", "卸载插件失败", errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const openToolTest = (server: McpServer, tool: McpTool) => {
    testEpoch.current++;
    setTesting(false);
    setToolTest({ server, tool });
    setTestArgs(JSON.stringify(schemaSkeleton(tool.inputSchema), null, 2));
    setTestResult(null);
    setTestError(null);
  };

  const callLock = useRef(false);
  const runToolTest = async () => {
    if (!toolTest || testing || callLock.current) return;
    setTestResult(null);
    let args: unknown;
    try {
      args = JSON.parse(testArgs);
      if (!args || typeof args !== "object" || Array.isArray(args)) {
        throw new Error("工具参数必须是 JSON 对象");
      }
    } catch (error) {
      setTestError(errorMessage(error));
      return;
    }
    const ticket = ++testEpoch.current;
    callLock.current = true;
    setTesting(true);
    setTestError(null);
    setTestResult(null);
    try {
      const result = await api.mcpToolCall(
        toolTest.server.id,
        toolTest.tool.toolName,
        args as Record<string, unknown>,
      );
      if (ticket === testEpoch.current)
        setTestResult(JSON.stringify(result, null, 2));
    } catch (error) {
      if (ticket === testEpoch.current) setTestError(errorMessage(error));
    } finally {
      callLock.current = false;
      if (ticket === testEpoch.current) setTesting(false);
    }
  };

  const toggleExpand = async (server: McpServer) => {
    const next = !expanded[server.id];
    setExpanded((current) => ({ ...current, [server.id]: next }));
    if (!next || toolsByServer[server.id]) return;
    const revision = toolEpoch.current;
    try {
      const list = await api.mcpToolList(server.id);
      if (revision !== toolEpoch.current) return;
      setToolsByServer((current) => ({ ...current, [server.id]: list }));
    } catch (error) {
      if (revision === toolEpoch.current) {
        setExpanded((c) => ({ ...c, [server.id]: false }));
        notify("error", "读取 MCP 工具失败", errorMessage(error));
      }
    }
  };

  const saveDraft = async () => {
    if (!draft) return;
    if (draft.transport === "stdio" && !draft.command.trim()) {
      setDraftError("stdio 模式需要启动命令");
      return;
    }
    if (draft.transport === "http") {
      try {
        const u = new URL(draft.url);
        if (!["https:", "http:"].includes(u.protocol)) throw Error();
      } catch {
        setDraftError("MCP URL 必须使用 http 或 https");
        return;
      }
    }
    if (!draft.name.trim()) {
      setDraftError("请填写 MCP 服务器名称");
      return;
    }
    setBusy("save-mcp");
    setDraftError(null);
    try {
      const input: McpServerInput = {
        id: draft.id ?? null,
        name: draft.name.trim(),
        transport: draft.transport,
        command: draft.transport === "stdio" ? draft.command.trim() : "",
        args:
          draft.transport === "stdio"
            ? draft.argsText
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean)
            : [],
        env:
          draft.transport === "stdio"
            ? parseObject(draft.envText, "环境变量")
            : {},
        url: draft.transport === "http" ? draft.url.trim() : "",
        headers:
          draft.transport === "http"
            ? parseObject(draft.headersText, "请求头")
            : {},
        enabled: draft.enabled,
        autoApprove: draft.autoApprove,
      };
      await api.mcpServerSave(input);
      setDraft(null);
      await loadAll();
      notify("success", "MCP 服务器已保存", "点击“刷新工具”建立连接并加载工具");
    } catch (error) {
      setDraftError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const groupedTools = useMemo(() => {
    const groups: Record<string, ToolInfo[]> = {
      builtin: [],
      skill: [],
      mcp: [],
    };
    for (const tool of list.registry) {
      (groups[tool.source] ??= []).push(tool);
    }
    return groups;
  }, [list.registry]);

  return (
    <div className="view xh-view">
      <div className="page">
        <header className="xh-top">
          <span className="xh-brand">
            <Puzzle size={18} />
            <h1>扩展中心</h1>
          </span>
          <TitlebarDrag />
          <Button
            size="sm"
            disabled={loading || !!busy}
            onClick={() => void loadAll()}
          >
            <RefreshCw size={14} className={loading ? "spin" : ""} />
            刷新
          </Button>
        </header>
        <div className="xh-shell">
          <nav className="xh-nav" aria-label="扩展分类">
            {TABS.map(({ id, icon: Icon }) => (
              <button
                type="button"
                key={id}
                aria-current={tab === id ? "page" : undefined}
                onClick={() => switchTab(id)}
              >
                <Icon size={16} />
                <span>{tabText[id].label}</span>
                <small>{failures[id] ? "—" : totals[id]}</small>
              </button>
            ))}
            <button className="xh-dir" onClick={() => openPath(dataDir)}>
              <FolderOpen size={15} />
              数据目录
            </button>
          </nav>
          <main className="xh-main" key={tab}>
            <div className="xh-document">
              <div className="xh-heading">
                <div>
                  <h2>{tabText[tab].label}</h2>
                  <p>{tabText[tab].description}</p>
                </div>
                {tab !== "registry" && (
                  <Button
                    variant="primary"
                    disabled={!!busy || loading}
                    onClick={() =>
                      tab === "mcp"
                        ? (setDraftError(null), setDraft(emptyDraft()))
                        : void prepare(tab === "skills" ? "skill" : "plugin")
                    }
                  >
                    <Plus size={14} />
                    {tab === "skills"
                      ? "安装 Skill"
                      : tab === "mcp"
                        ? "添加服务器"
                        : "安装插件"}
                  </Button>
                )}
              </div>
              <div className="xh-toolbar">
                <label className="xh-search">
                  <Search size={14} />
                  <input
                    aria-label="搜索当前分类"
                    placeholder="搜索当前分类"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setQuery("");
                    }}
                  />
                </label>
                {tab !== "plugins" && (
                  <select
                    className="xh-filter"
                    aria-label="筛选扩展"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value as Filter)}
                  >
                    <option value="all">全部</option>
                    {tab === "registry" ? (
                      <>
                        <option value="builtin">内置工具</option>
                        <option value="skill">Skill</option>
                        <option value="mcp">MCP</option>
                      </>
                    ) : (
                      <>
                        <option value="enabled">已启用</option>
                        <option value="disabled">已停用</option>
                      </>
                    )}
                  </select>
                )}
                {owner && (
                  <button
                    className="xh-owner"
                    onClick={() => setOwner(null)}
                    title="清除筛选"
                  >
                    {plugins.find((p) => p.id === owner)?.name || owner}
                    <X size={12} />
                  </button>
                )}
              </div>
              {failures[tab] ? (
                <div className="xh-empty" role="alert">
                  <AlertTriangle size={22} />
                  <strong>当前分类加载失败</strong>
                  <p>{failures[tab]}</p>
                  <Button
                    onClick={() => void loadAll()}
                    disabled={loading || !!busy}
                  >
                    重试
                  </Button>
                </div>
              ) : loading && !totals[tab] ? (
                <div className="xh-empty" role="status">
                  <Loader2 className="spin" />
                  正在读取扩展…
                </div>
              ) : !list[tab].length && (query || filter !== "all" || owner) ? (
                <div className="xh-empty">
                  <Search size={22} />
                  <strong>没有匹配项</strong>
                  <Button onClick={clearFilter}>清除筛选</Button>
                </div>
              ) : (
                <fieldset className="xh-items" disabled={!!busy || loading}>
                  {tab === "skills" ? (
                    <section className="settings-section">
                      <div className="form-section-head">
                        工作流列表
                        <span className="right">
                          <Badge>
                            <span>已启用</span>{" "}
                            {skills.filter((s) => s.enabled).length} /{" "}
                            {skills.length}
                          </Badge>
                        </span>
                      </div>
                      <div className="body">
                        <div className="field-hint">
                          Skill 是可复用的工作流说明包，包含 SKILL.md
                          以及可选脚本和模板。 启用后 Agent
                          会在任务匹配时先读取说明，再按其中的步骤执行。
                        </div>
                        {skills.length === 0 ? (
                          <div className="ext-empty">
                            <Puzzle size={20} />
                            <div className="ext-empty-title">
                              还没有安装 Skill
                            </div>
                            <div className="ext-empty-copy">
                              选择一个包含 SKILL.md
                              的文件夹导入。你可以从社区下载 Skill，
                              也可以为自己的项目编写发布、测试或文档流程。
                            </div>
                            <details className="xh-example">
                              <summary>查看清单示例</summary>
                              <pre className="ext-code">{SKILL_SAMPLE}</pre>
                            </details>
                          </div>
                        ) : (
                          <div className="ext-grid">
                            {list.skills.map((skill) => (
                              <article
                                className="ext-card"
                                key={skill.id}
                                aria-label={skill.name}
                              >
                                <div className="ext-card-head">
                                  <div className="ext-card-title">
                                    <Puzzle size={13} />
                                    <span className="name">{skill.name}</span>
                                  </div>
                                  <div className="ext-card-actions">
                                    <Switch
                                      checked={skill.enabled}
                                      label="启用 Skill"
                                      disabled={!!busy}
                                      onChange={() => void toggleSkill(skill)}
                                    />
                                    <Button
                                      size="xs"
                                      disabled={!!busy}
                                      onClick={() =>
                                        void prepare("skill", skill)
                                      }
                                    >
                                      <BookOpen size={13} />
                                      阅读说明
                                    </Button>
                                    <IconButton
                                      label="打开 Skill 目录"
                                      size="sm"
                                      onClick={() =>
                                        openPath(
                                          skill.path.replace(
                                            /[\\/][^\\/]+$/,
                                            "",
                                          ),
                                        )
                                      }
                                    >
                                      <FolderOpen size={11} />
                                    </IconButton>
                                    <IconButton
                                      label="删除 Skill"
                                      size="sm"
                                      onClick={() => setDeleteSkill(skill)}
                                    >
                                      <Trash2 size={11} />
                                    </IconButton>
                                  </div>
                                </div>
                                <div className="ext-card-meta">
                                  <Badge
                                    tone={skill.enabled ? "ok" : undefined}
                                  >
                                    {skill.enabled ? "已启用" : "已停用"}
                                  </Badge>
                                  {skill.pluginId ? (
                                    <Badge>
                                      {plugins.find(
                                        (p) => p.id === skill.pluginId,
                                      )?.name || "插件包"}
                                    </Badge>
                                  ) : (
                                    <Badge>独立安装</Badge>
                                  )}
                                  <span className="path mono" data-i18n-skip>
                                    {skill.path}
                                  </span>
                                </div>
                                <div className="ext-desc" data-i18n-skip="true">
                                  {skill.description}
                                </div>
                              </article>
                            ))}
                          </div>
                        )}
                      </div>
                    </section>
                  ) : null}

                  {tab === "mcp" ? (
                    <section className="settings-section">
                      <div className="form-section-head">
                        服务器列表
                        <span className="right">
                          <Badge>
                            <span>已启用</span>{" "}
                            {servers.filter((s) => s.enabled).length} /{" "}
                            {servers.length}
                          </Badge>
                        </span>
                      </div>
                      <div className="body">
                        <div className="field-hint">
                          MCP 服务器把外部工具接入
                          Agent。默认每次调用都会请求你的批准；
                          只有明确开启“自动授权”的服务器才会直接执行。stdio
                          服务器会在首次 使用时启动，禁用或删除时结束进程。
                        </div>
                        {servers.length === 0 ? (
                          <div className="ext-empty">
                            <Plug size={20} />
                            <div className="ext-empty-title">
                              还没有配置 MCP 服务器
                            </div>
                            <div className="ext-empty-copy">
                              添加 stdio 命令（例如 npx 启动的 MCP 包）或
                              Streamable HTTP 服务，保存后刷新工具即可让 Agent
                              使用。
                            </div>
                          </div>
                        ) : (
                          <div className="ext-stack">
                            {list.mcp.map((server) => {
                              const open = Boolean(expanded[server.id]);
                              const list = toolsByServer[server.id] ?? [];
                              return (
                                <div className="ext-card" key={server.id}>
                                  <div className="ext-card-head">
                                    <button
                                      type="button"
                                      className="ext-expand"
                                      aria-expanded={open}
                                      onClick={() => void toggleExpand(server)}
                                    >
                                      {open ? (
                                        <ChevronDown size={13} />
                                      ) : (
                                        <ChevronRight size={13} />
                                      )}
                                      <Server size={13} />
                                      <span className="name">
                                        {server.name}
                                      </span>
                                    </button>
                                    <div className="ext-card-actions">
                                      <Badge
                                        tone={
                                          server.enabled
                                            ? mcpStatusTone(server.status)
                                            : undefined
                                        }
                                      >
                                        {serverStatus(server)}
                                      </Badge>
                                      <Badge>
                                        {server.transport.toUpperCase()}
                                      </Badge>
                                      {server.autoApprove ? (
                                        <Badge tone="warn">自动授权</Badge>
                                      ) : null}
                                      <Switch
                                        checked={server.enabled}
                                        label="启用服务器"
                                        disabled={!!busy}
                                        onChange={() =>
                                          void toggleServer(server)
                                        }
                                      />
                                      <Button
                                        size="xs"
                                        disabled={!!busy || !server.enabled}
                                        onClick={() =>
                                          void refreshServer(server)
                                        }
                                      >
                                        <RefreshCw size={12} />
                                        刷新工具
                                      </Button>
                                      <IconButton
                                        label="编辑服务器"
                                        size="sm"
                                        disabled={!!busy}
                                        onClick={() => {
                                          setDraftError(null);
                                          setDraft(draftFromServer(server));
                                        }}
                                      >
                                        <Wrench size={11} />
                                      </IconButton>
                                      <IconButton
                                        label="删除服务器"
                                        size="sm"
                                        onClick={() => setDeleteServer(server)}
                                      >
                                        <Trash2 size={11} />
                                      </IconButton>
                                    </div>
                                  </div>
                                  <div className="ext-card-meta">
                                    {server.pluginId && (
                                      <Badge>
                                        {plugins.find(
                                          (p) => p.id === server.pluginId,
                                        )?.name ?? "插件包"}
                                      </Badge>
                                    )}
                                    <span className="path mono" data-i18n-skip>
                                      {serverLocation(server)}
                                    </span>
                                    {server.lastRefreshedAt && (
                                      <small>
                                        <span>上次发现</span> ·{" "}
                                        <time dateTime={server.lastRefreshedAt}>
                                          {new Date(
                                            server.lastRefreshedAt,
                                          ).toLocaleString()}
                                        </time>
                                      </small>
                                    )}
                                  </div>
                                  {server.lastError ? (
                                    <div className="ext-error">
                                      <AlertTriangle size={11} />{" "}
                                      {server.lastError}
                                    </div>
                                  ) : null}
                                  {open ? (
                                    <div className="ext-tool-list">
                                      {list.length === 0 ? (
                                        <div className="ext-empty-copy">
                                          {toolsByServer[server.id] ===
                                          undefined
                                            ? "正在读取缓存…"
                                            : !server.enabled
                                              ? "服务器已停用。"
                                              : server.status === "ready"
                                                ? "上次发现未返回工具。"
                                                : "尚未加载工具。点击刷新建立连接。"}
                                        </div>
                                      ) : (
                                        list.map((tool) => (
                                          <div
                                            className="ext-tool"
                                            key={tool.name}
                                          >
                                            <span
                                              className="ext-tool-name mono"
                                              data-i18n-skip
                                            >
                                              {tool.toolName}
                                            </span>
                                            {tool.readonly ? (
                                              <Badge tone="info">
                                                只读声明
                                              </Badge>
                                            ) : null}
                                            <span
                                              className="ext-tool-desc"
                                              data-i18n-skip={
                                                tool.description
                                                  ? true
                                                  : undefined
                                              }
                                            >
                                              {tool.description || "无描述"}
                                            </span>
                                            <button
                                              type="button"
                                              className="ext-tool-test"
                                              disabled={!server.enabled}
                                              onClick={() =>
                                                openToolTest(server, tool)
                                              }
                                            >
                                              <Play size={9} /> 测试
                                            </button>
                                          </div>
                                        ))
                                      )}
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </section>
                  ) : null}

                  {tab === "plugins" ? (
                    <section className="settings-section">
                      <div className="form-section-head">
                        已安装的插件包
                        <span className="right">
                          <Badge>{plugins.length}</Badge>
                        </span>
                      </div>
                      <div className="body">
                        <div className="field-hint">
                          插件包用一个 plugin.json 清单同时分发多个 Skill 与 MCP
                          服务器。 卸载插件会移除它安装的 Skill、MCP
                          配置和本地副本，不会影响你的项目文件。
                        </div>
                        {plugins.length === 0 ? (
                          <div className="ext-empty">
                            <Package size={20} />
                            <div className="ext-empty-title">
                              还没有安装插件包
                            </div>
                            <div className="ext-empty-copy">
                              文件夹根目录放置 plugin.json，声明 skills 与
                              mcpServers 后即可导入。
                            </div>
                            <details className="xh-example">
                              <summary>查看清单示例</summary>
                              <pre className="ext-code">{PLUGIN_SAMPLE}</pre>
                            </details>
                          </div>
                        ) : (
                          <div className="ext-grid">
                            {list.plugins.map((plugin) => (
                              <div className="ext-card" key={plugin.id}>
                                <div className="ext-card-head">
                                  <div className="ext-card-title">
                                    <Package size={13} />
                                    <span className="name">{plugin.name}</span>
                                    {plugin.version ? (
                                      <Badge>v{plugin.version}</Badge>
                                    ) : null}
                                  </div>
                                  <div className="ext-card-actions">
                                    <IconButton
                                      label="打开插件目录"
                                      size="sm"
                                      onClick={() => openPath(plugin.path)}
                                    >
                                      <FolderOpen size={11} />
                                    </IconButton>
                                    <IconButton
                                      label="卸载插件"
                                      size="sm"
                                      onClick={() => setDeletePlugin(plugin)}
                                    >
                                      <Trash2 size={11} />
                                    </IconButton>
                                  </div>
                                </div>
                                <div className="ext-card-meta">
                                  <button
                                    className="xh-owned"
                                    onClick={() =>
                                      switchTab("skills", plugin.id)
                                    }
                                  >
                                    {plugin.skills} Skills{" "}
                                    <ChevronRight size={11} />
                                  </button>
                                  <button
                                    className="xh-owned"
                                    onClick={() => switchTab("mcp", plugin.id)}
                                  >
                                    {plugin.mcpServers} MCP{" "}
                                    <ChevronRight size={11} />
                                  </button>
                                </div>
                                <div
                                  className="ext-desc"
                                  data-i18n-skip={
                                    plugin.description ? true : undefined
                                  }
                                >
                                  {plugin.description || "没有提供说明"}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </section>
                  ) : null}

                  {tab === "registry" ? (
                    <section className="settings-section">
                      <div className="form-section-head">
                        工具声明
                        <span className="right">
                          <Badge>{tools.length}</Badge>
                        </span>
                      </div>
                      <div className="body">
                        <div className="field-hint">
                          这里展示工具声明；最终是否允许执行，取决于当前任务和审批策略。
                        </div>
                        {!tools.length && (
                          <p className="xh-empty">尚无已注册的工具。</p>
                        )}
                        {(["builtin", "skill", "mcp"] as const)
                          .filter((source) => groupedTools[source]?.length)
                          .map((source) => (
                            <div className="ext-registry-group" key={source}>
                              <div className="ext-registry-head">
                                {source === "builtin"
                                  ? "内置工具"
                                  : source === "skill"
                                    ? "SKILL 工具"
                                    : "MCP 工具"}
                                <span className="ext-tab-count">
                                  {groupedTools[source]?.length ?? 0}
                                </span>
                              </div>
                              <div className="ext-stack">
                                {(groupedTools[source] ?? []).map((tool) => (
                                  <div className="ext-tool-row" key={tool.name}>
                                    <span
                                      className="ext-tool-name mono"
                                      data-i18n-skip
                                    >
                                      {tool.name}
                                    </span>
                                    <Badge tone={sourceTone(tool.source)}>
                                      {tool.source.toUpperCase()}
                                    </Badge>
                                    {tool.server ? (
                                      <Badge>
                                        <span data-i18n-skip>
                                          {tool.server}
                                        </span>
                                      </Badge>
                                    ) : null}
                                    {tool.readonly ? (
                                      <Badge tone="info">只读声明</Badge>
                                    ) : null}
                                    {tool.requiresApproval ? (
                                      <Badge tone="warn">
                                        <ShieldCheck size={9} />{" "}
                                        {tool.source === "builtin"
                                          ? "受审批策略约束"
                                          : "需批准"}
                                      </Badge>
                                    ) : (
                                      <Badge>
                                        {tool.source === "mcp"
                                          ? "自动授权"
                                          : tool.readonly
                                            ? "只读调用"
                                            : "按运行时策略"}
                                      </Badge>
                                    )}
                                    <span
                                      className="ext-tool-desc"
                                      data-i18n-skip={
                                        tool.source === "mcp" ? true : undefined
                                      }
                                    >
                                      {tool.description}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                      </div>
                    </section>
                  ) : null}
                </fieldset>
              )}
              {(tab === "mcp" || tab === "plugins") && (
                <div className="ext-footnote">
                  <ShieldCheck size={13} />
                  <span>
                    MCP 环境变量和请求头以明文存储在本机 SQLite
                    中。请避免填写长期密钥。
                  </span>
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
      {review && (
        <PackageReview
          review={review}
          busy={busy === "install"}
          error={reviewError}
          onClose={() => setReview(null)}
          onInstall={() => void installReviewed()}
        />
      )}
      <ExtensionDialog
        busy={busy === "save-mcp"}
        open={draft !== null}
        onClose={() => {
          if (busy !== "save-mcp") setDraft(null);
        }}
        kicker="服务器配置"
        title={draft?.id ? "编辑 MCP 服务器" : "添加 MCP 服务器"}
        footer={
          <>
            <Button
              disabled={busy === "save-mcp"}
              onClick={() => setDraft(null)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              onClick={() => void saveDraft()}
              disabled={busy === "save-mcp"}
            >
              {busy === "save-mcp" ? <Loader2 size={12} /> : null} 保存
            </Button>
          </>
        }
      >
        {draft ? (
          <fieldset
            disabled={busy === "save-mcp"}
            className="ext-form xh-items"
          >
            {draftError && (
              <div className="xh-error" role="alert">
                {draftError}
              </div>
            )}
            <div className="ext-presets">
              <span className="field-label">快速模板</span>
              <Button
                size="sm"
                onClick={() =>
                  setDraft({
                    ...draft,
                    name: "memory",
                    transport: "stdio",
                    command: "npx",
                    argsText: "-y\n@modelcontextprotocol/server-memory",
                    envText: "{}",
                  })
                }
              >
                Memory
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  setDraft({
                    ...draft,
                    name: "filesystem",
                    transport: "stdio",
                    command: "npx",
                    argsText:
                      "-y\n@modelcontextprotocol/server-filesystem\nC:\\path\\to\\folder",
                    envText: "{}",
                  })
                }
              >
                Filesystem
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  setDraft({
                    ...draft,
                    name: "fetch",
                    transport: "stdio",
                    command: "uvx",
                    argsText: "mcp-server-fetch",
                    envText: "{}",
                  })
                }
              >
                Fetch
              </Button>
            </div>
            <div className="ext-form-grid">
              <Field label="名称">
                <Input
                  value={draft.name}
                  onChange={(event) =>
                    setDraft({ ...draft, name: event.target.value })
                  }
                  placeholder="例如 docs 或 filesystem"
                />
              </Field>
              <Field label="传输方式">
                <select
                  className="input"
                  aria-label="传输方式"
                  value={draft.transport}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      transport:
                        event.target.value === "http" ? "http" : "stdio",
                    })
                  }
                >
                  <option value="stdio">stdio（本地进程）</option>
                  <option value="http">Streamable HTTP</option>
                </select>
              </Field>
            </div>
            {draft.transport === "stdio" ? (
              <>
                <Field
                  label="启动命令"
                  hint="在 Windows 上通过 cmd /C 启动，因此 npx、uvx 等 .cmd 包可以直接使用。"
                >
                  <Input
                    className="mono"
                    value={draft.command}
                    onChange={(event) =>
                      setDraft({ ...draft, command: event.target.value })
                    }
                    placeholder="npx"
                    data-i18n-skip
                  />
                </Field>
                <Field label="参数（每行一个）">
                  <Textarea
                    rows={4}
                    className="mono"
                    value={draft.argsText}
                    onChange={(event) =>
                      setDraft({ ...draft, argsText: event.target.value })
                    }
                    placeholder={"-y\n@modelcontextprotocol/server-memory"}
                    data-i18n-skip
                  />
                </Field>
                <Field
                  label="环境变量（JSON）"
                  hint="令牌会以明文保存在本机 SQLite 的服务器配置中。"
                >
                  <Textarea
                    rows={3}
                    className="mono"
                    value={draft.envText}
                    onChange={(event) =>
                      setDraft({ ...draft, envText: event.target.value })
                    }
                    data-i18n-skip
                  />
                </Field>
              </>
            ) : (
              <>
                <Field label="服务器 URL">
                  <Input
                    className="mono"
                    value={draft.url}
                    onChange={(event) =>
                      setDraft({ ...draft, url: event.target.value })
                    }
                    placeholder="https://example.com/mcp"
                    data-i18n-skip
                  />
                </Field>
                <Field label="请求头（JSON）">
                  <Textarea
                    rows={3}
                    className="mono"
                    value={draft.headersText}
                    onChange={(event) =>
                      setDraft({ ...draft, headersText: event.target.value })
                    }
                    data-i18n-skip
                  />
                </Field>
              </>
            )}
            <div className="ext-form-toggles">
              <label className="ext-toggle-row">
                <span>
                  <span className="ext-toggle-title">启用服务器</span>
                  <span className="ext-toggle-desc">
                    禁用时隐藏其工具并结束已启动的本地进程。
                  </span>
                </span>
                <Switch
                  label="启用服务器"
                  checked={draft.enabled}
                  onChange={(enabled) => setDraft({ ...draft, enabled })}
                />
              </label>
              <label className="ext-toggle-row">
                <span>
                  <span className="ext-toggle-title">自动授权工具调用</span>
                  <span className="ext-toggle-desc">
                    开启后该服务器的工具不再逐次请求批准。只对完全信任的服务器启用。
                  </span>
                </span>
                <Switch
                  label="自动授权"
                  checked={draft.autoApprove}
                  onChange={(autoApprove) =>
                    setDraft({ ...draft, autoApprove })
                  }
                />
              </label>
            </div>
            <div className="warning-box">
              保存后工具缓存会清空。点击服务器卡片上的刷新按钮重新连接并加载工具。
            </div>
          </fieldset>
        ) : null}
      </ExtensionDialog>

      <ExtensionDialog
        busy={testing}
        open={toolTest !== null}
        onClose={() => {
          testEpoch.current++;
          setToolTest(null);
        }}
        kicker="手动调用"
        title={
          toolTest
            ? `测试工具 · ${toolTest.server.name} / ${toolTest.tool.toolName}`
            : "测试工具"
        }
        footer={
          <>
            <Button
              disabled={testing}
              onClick={() => {
                testEpoch.current++;
                setToolTest(null);
              }}
            >
              关闭
            </Button>
            <Button
              variant="primary"
              disabled={testing}
              onClick={() => void runToolTest()}
            >
              {testing ? (
                <Loader2
                  size={12}
                  style={{ animation: "spin .8s linear infinite" }}
                />
              ) : (
                <Play size={12} />
              )}
              运行调用
            </Button>
          </>
        }
      >
        {toolTest ? (
          <div className="ext-form">
            <div className="field-hint">
              测试调用会直接连接 MCP 服务器并执行 tools/call，不经过 Agent
              的逐次审批。请先确认参数不会产生你不希望发生的副作用。
            </div>
            <Field label="参数（JSON）">
              <Textarea
                rows={6}
                className="mono"
                disabled={testing}
                value={testArgs}
                onChange={(event) => setTestArgs(event.target.value)}
                data-i18n-skip
              />
            </Field>
            {testError ? (
              <div className="ext-error">
                <AlertTriangle size={11} /> {testError}
              </div>
            ) : null}
            {testResult ? (
              <div className="ext-test-result">
                <div className="ext-registry-head">调用结果</div>
                <pre className="ext-code">{testResult}</pre>
              </div>
            ) : null}
          </div>
        ) : null}
      </ExtensionDialog>

      <ConfirmRemoval
        open={deleteSkill !== null}
        title="删除 Skill"
        message={
          <>
            将删除 <strong>{deleteSkill?.name}</strong>{" "}
            及其本地副本。项目文件不会被修改。
          </>
        }
        loading={!!busy}
        confirmLabel="删除"
        danger
        onCancel={() => setDeleteSkill(null)}
        onConfirm={() => {
          if (deleteSkill && !busy) void removeSkill(deleteSkill);
        }}
      />
      <ConfirmRemoval
        open={deleteServer !== null}
        title="删除 MCP 服务器"
        message={
          <>
            将删除 <strong>{deleteServer?.name}</strong>{" "}
            的配置、工具缓存并结束进程。
          </>
        }
        loading={!!busy}
        confirmLabel="删除"
        danger
        onCancel={() => setDeleteServer(null)}
        onConfirm={() => {
          if (deleteServer && !busy) void removeServer(deleteServer);
        }}
      />
      <ConfirmRemoval
        open={deletePlugin !== null}
        title="卸载插件包"
        message={
          <>
            将卸载 <strong>{deletePlugin?.name}</strong> 以及它安装的 Skill 和
            MCP 服务器。你的项目文件不会被修改。
          </>
        }
        loading={!!busy}
        confirmLabel="卸载"
        danger
        onCancel={() => setDeletePlugin(null)}
        onConfirm={() => {
          if (deletePlugin && !busy) void removePlugin(deletePlugin);
        }}
      />
    </div>
  );
}
