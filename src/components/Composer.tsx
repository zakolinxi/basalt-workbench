import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  AlertTriangle,
  ArrowUp,
  Brain,
  Check,
  ChevronDown,
  Database,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  GitFork,
  ImagePlus,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Square,
  Wallet,
  X,
} from "lucide-react";
import { isRemote } from "../lib/bridge";
import { pickBrowserFiles, pickPaths, readFileBase64 } from "../lib/platform";
import clsx from "clsx";
import { api, errorMessage } from "../lib/api";
import { useAppStore, currentProject, currentSession } from "../lib/store";
import { routeExplanation } from "../lib/gatewayRouting";
import { composerRoute, modelUnavailable, pickerResults, routeLabels } from "../lib/modelPicker";
import { providerProtocolLabel, estimateTokens, formatBytes, formatMoney, relativeTime } from "../lib/format";
import { APPROVAL_OPTIONS, approvalMode, approvalOption } from "../lib/permissions";
import { pickAndAddProject } from "../lib/project";
import type {
  Attachment,
  ContextUsage,
  ModelEndpointView,
  Provider,
  ProviderBalance,
  ReasoningEffort,
  UsageStats,
} from "../lib/types";
import { ReasoningPicker } from "./ReasoningPicker";
import { sessionTask } from "../lib/conversations";
import { isReasoningEffort } from "../lib/reasoning";
import { Badge, IconButton, MediaThumb, useClickOutside } from "./ui";

const FILE_FILTERS = [
  {
    name: "图片与文本文件",
    extensions: [
      "png",
      "jpg",
      "jpeg",
      "webp",
      "gif",
      "txt",
      "md",
      "json",
      "js",
      "jsx",
      "ts",
      "tsx",
      "rs",
      "py",
      "go",
      "java",
      "c",
      "cpp",
      "h",
      "cs",
      "toml",
      "yaml",
      "yml",
      "xml",
      "html",
      "css",
      "sql",
      "sh",
      "ps1",
    ],
  },
];

function compact(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`;
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1).replace(/\.0$/, "")}k`;
  }
  return String(value);
}

function compactContext(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`;
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return String(value);
}

function fullTokens(value: number): string {
  return value.toLocaleString("en-US");
}

export function Composer() {
  const session = useAppStore(currentSession);
  const project = useAppStore(currentProject);
  const projectGit = useAppStore((state) => state.projectGit);
  const projects = useAppStore((state) => state.projects);
  const messages = useAppStore((state) => state.messages);
  const setCurrentProject = useAppStore((state) => state.setCurrentProject);
  const refreshGit = useAppStore((state) => state.refreshGit);
  const refreshChanges = useAppStore((state) => state.refreshChanges);
  const closeOpenFile = useAppStore((state) => state.closeOpenFile);
  const setDiff = useAppStore((state) => state.setDiff);
  const providers = useAppStore((state) => state.providers);
  const settings = useAppStore((state) => state.settings);
  const activeChat = useAppStore((state) => state.activeChat);
  const imageChatBusy = useAppStore((state) => state.imageChatBusy);
  const tasks = useAppStore((state) => state.tasks);
  const activeTaskId = useAppStore((state) => state.activeTaskId);
  const queuedMessages = useAppStore((state) => state.queuedMessages);
  const sendMessage = useAppStore((state) => state.sendMessage);
  const queueMessage = useAppStore((state) => state.queueMessage);
  const cancelChat = useAppStore((state) => state.cancelChat);
  const stopTask = useAppStore((state) => state.stopTask);
  const updateSessionModel = useAppStore((state) => state.updateSessionModel);
  const updateSessionReasoning = useAppStore(
    (state) => state.updateSessionReasoning,
  );
  const setApprovalMode = useAppStore((state) => state.setApprovalMode);
  const setView = useAppStore((state) => state.setView);
  const notify = useAppStore((state) => state.notify);

  const chatProviders = useMemo(
    () =>
      providers.filter(
        (provider) =>
          provider.category === "chat" && provider.enabled && !provider.isTemplate,
      ),
    [providers],
  );
  const [mode, setMode] = useState<"chat" | "agent">("agent");
  const [providerId, setProviderId] = useState("");
  const [model, setModel] = useState("");
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [permissionOpen, setPermissionOpen] = useState(false);
  const [unsavedEffort, setUnsavedEffort] = useState<ReasoningEffort>("auto");
  const reasoning = session ? (isReasoningEffort(session.reasoningEffort) ? session.reasoningEffort : "auto") : unsavedEffort;
  const [reasoningOpen, setReasoningOpen] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [branches, setBranches] = useState<string[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(false);
  const [branchBusy, setBranchBusy] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [newBranch, setNewBranch] = useState("");
  const [contextUsage, setContextUsage] = useState<ContextUsage | null>(null);
  const [contextOpen, setContextOpen] = useState(false);
  const [contextLoading, setContextLoading] = useState(false);
  const [usageStats, setUsageStats] = useState<UsageStats | null>(null);
  const [cacheOpen, setCacheOpen] = useState(false);
  const [balance, setBalance] = useState<ProviderBalance | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [balanceOpen, setBalanceOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const modelPickerRef = useClickOutside<HTMLDivElement>(
    () => setModelPickerOpen(false),
    modelPickerOpen,
  );
  const permissionRef = useClickOutside<HTMLDivElement>(
    () => setPermissionOpen(false),
    permissionOpen,
  );
  const projectMenuRef = useClickOutside<HTMLDivElement>(
    () => setProjectMenuOpen(false),
    projectMenuOpen,
  );
  const branchMenuRef = useClickOutside<HTMLDivElement>(
    () => setBranchMenuOpen(false),
    branchMenuOpen,
  );
  const contextRef = useClickOutside<HTMLDivElement>(
    () => setContextOpen(false),
    contextOpen,
  );
  const cacheRef = useClickOutside<HTMLDivElement>(
    () => setCacheOpen(false),
    cacheOpen,
  );
  const balanceRef = useClickOutside<HTMLDivElement>(
    () => setBalanceOpen(false),
    balanceOpen,
  );
  const provider = chatProviders.find((item) => item.id === providerId) ?? null;
  const modelInfo = provider?.models.find((item) => item.id === model.trim()) ?? null;
  const supportsReasoning =
    modelInfo?.capabilities.reasoning !== "unsupported";
  const sessionActiveChat = Boolean(
    activeChat && (!session || activeChat.sessionId === session.id),
  );
  const streamBusy = sessionActiveChat || imageChatBusy;
  const activeTask = useMemo(()=>sessionTask(tasks,session?.id??null,activeTaskId),[tasks,session?.id,activeTaskId]);
  const taskBusy = Boolean(
    activeTask &&
      ["queued", "running", "waitingApproval"].includes(activeTask.status),
  );
  const aiBusy = streamBusy || taskBusy;
  const canStop = sessionActiveChat || taskBusy;
  const hasDraft = Boolean(text.trim() || attachments.length);
  const sessionQueued = queuedMessages.some(
    (item) => item.sessionId === session?.id,
  );
  const shouldQueue = aiBusy || sessionQueued;
  const isModelCommand = text.trim().toLowerCase() === "/model";
  const isImageCommand = mode === "chat" && /^\/img\s+/i.test(text.trim());
  const approval = approvalMode(settings);
  const approvalInfo = approvalOption(approval);
  const unavailable = modelInfo && modelUnavailable(modelInfo, mode);
  const stopVisible = canStop && !hasDraft;

  useEffect(() => {
    const route =
      mode === "agent" && settings.routing.agentExecute.providerId
        ? settings.routing.agentExecute
        : settings.routing.chat;
    const next = composerRoute(chatProviders, session, route);
    setProviderId(next.providerId);
    setModel(next.model);
  }, [
    chatProviders,
    mode,
    session?.id,
    session?.providerId,
    session?.model,
    settings.routing.chat.providerId,
    settings.routing.chat.model,
    settings.routing.agentExecute.providerId,
    settings.routing.agentExecute.model,
  ]);

  useEffect(() => {
    setText("");
    setAttachments([]);
    setModelPickerOpen(false);
    setPermissionOpen(false);
    setReasoningOpen(false);
    setContextOpen(false);
    setContextUsage(null);
    setUsageStats(null);
    setCacheOpen(false);
    setBalanceOpen(false);
  }, [session?.id]);

  useEffect(()=>{setUnsavedEffort("auto");},[project?.id,session?.id]);

  useEffect(() => {
    setBranchMenuOpen(false);
    setBranches([]);
    setBranchError(null);
    setNewBranch("");
  }, [project?.id]);

  useEffect(() => {
    if (!session?.id || !providerId || !model.trim()) {
      setContextUsage(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setContextLoading(true);
      api
        .contextUsage(session.id, providerId, model.trim(), mode)
        .then((usage) => {
          if (!cancelled) setContextUsage(usage);
        })
        .catch(() => {
          if (!cancelled) setContextUsage(null);
        })
        .finally(() => {
          if (!cancelled) setContextLoading(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [session?.id, providerId, model, mode, messages.length]);

  useEffect(() => {
    if (!session?.id || !providerId || !model.trim()) {
      setUsageStats(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .usageStats(session.id, providerId, model.trim())
        .then((stats) => {
          if (!cancelled) setUsageStats(stats);
        })
        .catch(() => {
          if (!cancelled) setUsageStats(null);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [session?.id, providerId, model, messages.length, activeChat]);

  useEffect(() => {
    if (!provider?.id || !provider.hasKey) {
      setBalance(null);
      setBalanceError(null);
      setBalanceLoading(false);
      setBalanceOpen(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setBalanceLoading(true);
      api
        .providerBalance(provider.id)
        .then((next) => {
          if (cancelled) return;
          setBalance(next);
          setBalanceError(null);
          if (!next) setBalanceOpen(false);
        })
        .catch((error) => {
          if (!cancelled) setBalanceError(errorMessage(error));
        })
        .finally(() => {
          if (!cancelled) setBalanceLoading(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // A completed turn changes the account balance; `messages.length` and the
    // stream flag are the cheapest stable signals for that moment.
  }, [
    provider?.id,
    provider?.hasKey,
    provider?.baseUrl,
    messages.length,
    sessionActiveChat,
  ]);

  useEffect(() => {
    setBalanceOpen(false);
    setBalanceError(null);
  }, [provider?.id]);

  const refreshBalance = async () => {
    if (!provider?.id || balanceLoading) return;
    setBalanceLoading(true);
    setBalanceError(null);
    try {
      const next = await api.providerBalance(provider.id);
      setBalance(next);
      if (!next) setBalanceOpen(false);
    } catch (error) {
      setBalanceError(errorMessage(error));
    } finally {
      setBalanceLoading(false);
    }
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setModelPickerOpen(false);
      setPermissionOpen(false);
      setReasoningOpen(false);
      setProjectMenuOpen(false);
      setBranchMenuOpen(false);
      setContextOpen(false);
      setCacheOpen(false);
      setBalanceOpen(false);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    const resize = () => {
      const area = textareaRef.current;
      if (!area) return;
      area.style.height = "auto";
      area.style.height = `${Math.min(200, Math.max(38, area.scrollHeight))}px`;
    };
    resize();
  }, [text]);

  useEffect(() => {
    const focusHandler = (event: Event) => {
      const detail = (event as CustomEvent).detail ?? {};
      if (detail.mode === "chat" || detail.mode === "agent") {
        setMode(detail.mode);
        setModelPickerOpen(false);
        setPermissionOpen(false);
      }
      if (typeof detail.text === "string") setText(detail.text);
      if (Array.isArray(detail.attachments)) {
        setAttachments(detail.attachments as Attachment[]);
      }
      textareaRef.current?.focus();
    };
    window.addEventListener("basalt:focus-composer", focusHandler);
    window.addEventListener("basalt:set-composer", focusHandler);
    return () => {
      window.removeEventListener("basalt:focus-composer", focusHandler);
      window.removeEventListener("basalt:set-composer", focusHandler);
    };
  }, []);

  const chooseModel = (id: string, nextModel: string) => {
    setProviderId(id);
    setModel(nextModel);
    if (session) void updateSessionModel(id, nextModel);
    setModelPickerOpen(false);
    textareaRef.current?.focus();
  };

  const chooseApproval = (next: (typeof APPROVAL_OPTIONS)[number]["value"]) => {
    setPermissionOpen(false);
    if (next !== approval) void setApprovalMode(next);
  };

  const chooseReasoning = (next: ReasoningEffort) => {
    setReasoningOpen(false);
    if (!session) setUnsavedEffort(next);
    else if (next !== reasoning) void updateSessionReasoning(next);
  };

  const switchMode = (next: "chat" | "agent") => {
    setMode(next);
    setModelPickerOpen(false);
    setPermissionOpen(false);
    setReasoningOpen(false);
  };

  const addAttachment = (attachment: Attachment) => {
    setAttachments((current) => {
      if (current.length >= 8) {
        notify("warning", "单条消息最多 8 个附件");
        return current;
      }
      return [...current, attachment];
    });
  };

  const importPaths = async (paths: string[]) => {
    setImporting(true);
    try {
      for (const path of paths.slice(0, 8)) {
        if (attachments.length >= 8) break;
        try {
          const attachment = await api.attachmentImport(path);
          addAttachment(attachment);
        } catch (error) {
          notify("error", "导入附件失败", errorMessage(error));
        }
      }
    } finally {
      setImporting(false);
    }
  };

  const importFiles = async (files: File[]) => {
    if (!files.length) return;
    setImporting(true);
    try {
      for (const file of files) {
        if (attachments.length >= 8) break;
        try {
          const base64 = await readFileBase64(file);
          const attachment = await api.attachmentImportBytes(
            file.name,
            file.type || null,
            base64,
          );
          addAttachment(attachment);
        } catch (error) {
          notify("error", `附件 ${file.name} 导入失败`, errorMessage(error));
        }
      }
    } finally {
      setImporting(false);
    }
  };

  const pickAttachments = async () => {
    try {
      if (isRemote()) {
        // The phone has no access to the PC's file system, so pick locally and
        // upload the bytes; the desktop stores them exactly the same way.
        const files = await pickBrowserFiles({
          multiple: true,
          accept: "image/*,.txt,.md,.json,.log,.pdf,.csv",
        });
        await importFiles(files);
        return;
      }
      const paths = await pickPaths({
        multiple: true,
        title: "添加图片或文本附件",
        filters: FILE_FILTERS,
      });
      await importPaths(paths);
    } catch (error) {
      notify("error", "无法打开文件选择器", errorMessage(error));
    }
  };

  const handleDrop = async (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (mode === "agent") {
      notify("warning", "Agent 模式暂不支持附件");
      return;
    }
    await importFiles(Array.from(event.dataTransfer.files).slice(0, 8));
  };

  const removeAttachment = async (attachment: Attachment) => {
    setAttachments((current) =>
      current.filter((item) => item.path !== attachment.path),
    );
    try {
      await api.attachmentDelete(attachment.path);
    } catch {
      /* already removed */
    }
  };

  const handleSend = () => {
    if (isModelCommand) {
      setText("");
      setModelPickerOpen(true);
      return;
    }
    if (!text.trim() && attachments.length === 0) return;
    if (!project) {
      notify("warning", "请先打开项目");
      return;
    }
    const imageCommand = mode === "chat" && /^\/img\s+/i.test(text.trim());
    if (!imageCommand && (!providerId || !model.trim())) {
      notify("warning", "请选择对话供应商与模型，或先在供应商页面完成配置");
      return;
    }
    if (!imageCommand && unavailable) {
      notify("warning", unavailable);
      return;
    }
    if (mode === "agent" && attachments.length > 0) {
      notify("warning", "Agent 模式暂不支持直接附件，请让 Agent 读取项目文件");
      return;
    }
    const payloadText = text.trim();
    const payloadAttachments = attachments;
    const payload = {
      text: payloadText,
      attachments: payloadAttachments,
      mode,
      providerId,
      model: model.trim(),
      reasoningEffort: supportsReasoning ? reasoning : undefined,
    };
    setText("");
    setAttachments([]);
    if (shouldQueue) {
      void queueMessage(payload);
    } else {
      void sendMessage(payload);
    }
  };

  const stopCurrent = () => {
    if (sessionActiveChat) void cancelChat();
    else if (activeTask) void stopTask(activeTask.id);
  };

  const toggleBranchMenu = async () => {
    if (!project) return;
    const next = !branchMenuOpen;
    setBranchMenuOpen(next);
    if (!next) return;
    setBranchError(null);
    setBranchesLoading(true);
    try {
      setBranches(await api.gitBranches(project.id));
    } catch (error) {
      setBranchError(errorMessage(error));
    } finally {
      setBranchesLoading(false);
    }
  };

  const switchBranch = async (branch: string) => {
    if (!project || branchBusy) return;
    if (branch === projectGit?.branch) {
      setBranchMenuOpen(false);
      return;
    }
    setBranchBusy(true);
    setBranchError(null);
    try {
      await api.gitCheckoutBranch(project.id, branch);
      closeOpenFile();
      setDiff(null);
      await refreshGit();
      await refreshChanges();
      setBranchMenuOpen(false);
      notify("success", "已切换分支", branch);
    } catch (error) {
      const message = errorMessage(error);
      setBranchError(message);
      notify("error", "切换分支失败", message);
    } finally {
      setBranchBusy(false);
    }
  };

  const createBranch = async () => {
    const name = newBranch.trim();
    if (!project || !name || branchBusy) return;
    setBranchBusy(true);
    setBranchError(null);
    try {
      await api.gitCreateBranch(project.id, name);
      closeOpenFile();
      setDiff(null);
      await refreshGit();
      await refreshChanges();
      setBranches(await api.gitBranches(project.id));
      setNewBranch("");
      setBranchMenuOpen(false);
      notify("success", "已新建并切换分支", name);
    } catch (error) {
      const message = errorMessage(error);
      setBranchError(message);
      notify("error", "新建分支失败", message);
    } finally {
      setBranchBusy(false);
    }
  };

  const contextSystem = contextUsage?.system ?? 0;
  const contextMessages =
    contextUsage?.messages ??
    estimateTokens(messages.map((message) => message.content).join("\n"));
  const contextTools = contextUsage?.tools ?? 0;
  const contextDraft = estimateTokens(text);
  const contextTotal =
    contextSystem + contextMessages + contextTools + contextDraft;
  const contextLimit = contextUsage?.limit ?? modelInfo?.contextLength ?? null;
  const contextPercent =
    contextLimit && contextLimit > 0
      ? Math.max(
          0,
          Math.round((contextTotal / contextLimit) * 1000) / 10,
        )
      : null;
  const contextDenom =
    contextLimit && contextLimit > 0
      ? contextLimit
      : Math.max(contextTotal, 1);
  const contextSegments = [
    { key: "system", value: contextSystem },
    { key: "history", value: contextMessages },
    { key: "tools", value: contextTools },
    { key: "draft", value: contextDraft },
  ].filter((segment) => segment.value > 0);
  const contextRemaining =
    contextLimit !== null ? Math.max(0, contextLimit - contextTotal) : null;
  const cacheRead = usageStats
    ? Math.min(usageStats.cachedTokens, usageStats.inputTokens)
    : 0;
  const cacheUncached = usageStats
    ? Math.max(0, usageStats.inputTokens - cacheRead)
    : 0;
  const cacheTotal = usageStats
    ? usageStats.inputTokens + usageStats.outputTokens
    : 0;
  const cacheRate =
    usageStats && usageStats.inputTokens > 0
      ? Math.min(
          100,
          Math.round((cacheRead / usageStats.inputTokens) * 1000) / 10,
        )
      : null;

  return (
    <div
      className={clsx("composer", dragging && "dragging")}
      onDragOver={(event) => {
        event.preventDefault();
        if (mode === "chat") setDragging(true);
      }}
      onDragEnter={(event) => {
        event.preventDefault();
        if (mode === "chat") setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) {
          setDragging(false);
        }
      }}
      onDrop={(event) => void handleDrop(event)}
    >
      {attachments.length > 0 ? (
        <div className="composer-attachments">
          {attachments.map((attachment) =>
            attachment.kind === "image" ? (
              <div key={attachment.path} style={{ position: "relative" }}>
                <MediaThumb
                  path={attachment.path}
                  alt={attachment.name}
                  thumb
                  className="composer-thumb"
                />
                <button
                  className="icon-btn sm"
                  style={{
                    position: "absolute",
                    top: -6,
                    right: -6,
                    background: "var(--bg-3)",
                    border: "1px solid var(--line-strong)",
                  }}
                  onClick={() => void removeAttachment(attachment)}
                  title="移除附件"
                >
                  <X size={10} />
                </button>
              </div>
            ) : (
              <span className="attachment-chip" key={attachment.path} title={attachment.path}>
                <FileText size={11} />
                <span className="name">{attachment.name}</span>
                <span className="mono" style={{ fontSize: 9, color: "var(--fg-3)" }}>
                  {formatBytes(attachment.size)}
                </span>
                <button
                  onClick={() => void removeAttachment(attachment)}
                  style={{ display: "grid", placeItems: "center", color: "var(--fg-3)" }}
                  title="移除附件"
                >
                  <X size={10} />
                </button>
              </span>
            ),
          )}
        </div>
      ) : null}
      <textarea
        ref={textareaRef}
        aria-label={mode === "agent" ? "Agent 任务说明" : "对话消息"}
        rows={1}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            handleSend();
          }
        }}
        placeholder={
          mode === "agent"
            ? "描述要完成的编程任务。Agent 会制定计划、请求审批并验证结果…"
            : "输入消息，或使用 /img 调用独立图像供应商生成图片…"
        }
        spellCheck={false}
      />
      <div className="composer-bar">
        {mode === "chat" ? (
          <IconButton
            label="添加图片或文本附件"
            onClick={() => void pickAttachments()}
            disabled={importing}
          >
            {importing ? <span className="spinner" /> : <Paperclip size={15} />}
          </IconButton>
        ) : null}
        <div className="segmented">
          <button
            className={mode === "chat" ? "active" : ""}
            onClick={() => switchMode("chat")}
            title="普通对话：不会操作文件或执行命令"
          >
            对话
          </button>
          <button
            className={mode === "agent" ? "active" : ""}
            onClick={() => switchMode("agent")}
            title="Agent：在授权项目中执行编程任务"
          >
            Agent
          </button>
        </div>
        <div className="composer-model">
          <ModelPicker
            mode={mode}
            providers={chatProviders}
            provider={provider}
            model={model}
            open={modelPickerOpen}
            rootRef={modelPickerRef}
            onToggle={() => {
              setPermissionOpen(false);
              setReasoningOpen(false);
              setModelPickerOpen((value) => !value);
            }}
            onSelectModel={chooseModel}
            onManage={() => {
              setModelPickerOpen(false);
              setView("providers");
            }}
          />
        </div>
        {provider && model && supportsReasoning && <ReasoningPicker value={reasoning} open={reasoningOpen} model={modelInfo?.name || model} onChoose={chooseReasoning} onClose={()=>setReasoningOpen(false)} onToggle={()=>{setModelPickerOpen(false);setPermissionOpen(false);setReasoningOpen(v=>!v);}} />}
        {mode === "agent" ? (
          <div className="permission-picker" ref={permissionRef}>
            <button
              type="button"
              className={clsx("permission-trigger", approval)}
              onClick={() => {
                setModelPickerOpen(false);
                setReasoningOpen(false);
                setPermissionOpen((value) => !value);
              }}
              title={`审批策略：${approvalInfo.label}（对后续 Agent 任务生效）`}
            >
              {approval === "ask" ? (
                <Shield size={12} />
              ) : approval === "auto" ? (
                <ShieldCheck size={12} />
              ) : (
                <ShieldAlert size={12} />
              )}
              {approvalInfo.label}
              <ChevronDown size={10} />
            </button>
            {permissionOpen ? (
              <div className="menu permission-menu">
                <div className="menu-label">Agent 审批策略</div>
                {APPROVAL_OPTIONS.map((option) => (
                  <button
                    type="button"
                    key={option.value}
                    className={clsx(
                      "permission-option",
                      approval === option.value && "active",
                    )}
                    onClick={() => chooseApproval(option.value)}
                  >
                    <span className={clsx("perm-icon", option.value)}>
                      {option.value === "ask" ? (
                        <Shield size={13} />
                      ) : option.value === "auto" ? (
                        <ShieldCheck size={13} />
                      ) : (
                        <ShieldAlert size={13} />
                      )}
                    </span>
                    <span className="perm-copy">
                      <span className="t">{option.label}</span>
                      <span className="d">{option.description}</span>
                    </span>
                    {approval === option.value ? (
                      <Check size={11} className="perm-check" />
                    ) : null}
                  </button>
                ))}
                <div className="permission-foot">新任务生效 · 危险命令始终由策略拦截</div>
              </div>
            ) : null}
          </div>
        ) : null}
        {modelInfo?.capabilities.tools === "unsupported" ? (
          <Badge tone="err">NO TOOLS</Badge>
        ) : null}
        <span className="spacer" />
        {isImageCommand ? (
          <span className="composer-hint">
            <ImagePlus size={11} /> IMAGE PROVIDER
          </span>
        ) : null}
        <button
          className={clsx("send-btn", stopVisible && "stop")}
          onClick={() => {
            if (stopVisible) stopCurrent();
            else handleSend();
          }}
          disabled={
            stopVisible
              ? false
              : !hasDraft ||
                (!isModelCommand && !isImageCommand && (!providerId || !model.trim() || !!unavailable))
          }
          title={
            stopVisible
              ? "停止生成"
              : shouldQueue
                ? "加入队列，本轮结束后发送"
                : "发送"
          }
          aria-label={
            stopVisible
              ? "停止生成"
              : shouldQueue
                ? "加入队列，本轮结束后发送"
                : "发送"
          }
        >
          {imageChatBusy && !stopVisible ? (
            <span className="spinner" style={{ borderTopColor: "var(--accent-fg)" }} />
          ) : stopVisible ? (
            <Square size={13} fill="currentColor" />
          ) : (
            <ArrowUp size={16} />
          )}
        </button>
      </div>
      {project ? (
        <div className="composer-meta">
          <div className="composer-workspace">
            <div className="composer-project-switch" ref={projectMenuRef}>
              <button
                type="button"
                className="composer-workspace-item composer-project-trigger"
                onClick={() => setProjectMenuOpen((value) => !value)}
                aria-haspopup="menu"
                aria-expanded={projectMenuOpen}
                title={project.path}
              >
                <Folder size={12} />
                <span className="name">{project.name || project.path}</span>
                <ChevronDown size={10} className="composer-project-chevron" />
              </button>
              {projectMenuOpen ? (
                <div className="composer-project-menu" role="menu">
                  <div className="composer-project-menu-label">切换工作区</div>
                  {projects.map((item) => (
                    <button
                      type="button"
                      role="menuitem"
                      key={item.id}
                      className={clsx(
                        "composer-project-option",
                        item.id === project.id && "active",
                      )}
                      onClick={() => {
                        setProjectMenuOpen(false);
                        if (item.id !== project.id) {
                          void setCurrentProject(item.id);
                        }
                      }}
                    >
                      <FolderOpen size={13} />
                      <span className="composer-project-option-meta">
                        <span className="n">{item.name}</span>
                        <span className="p">{item.path}</span>
                      </span>
                      {item.id === project.id ? (
                        <Check size={11} className="composer-project-check" />
                      ) : null}
                    </button>
                  ))}
                  <div className="composer-project-menu-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="composer-project-add"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      void pickAndAddProject();
                    }}
                  >
                    <FolderPlus size={13} /> 添加项目目录
                  </button>
                </div>
              ) : null}
            </div>
            {projectGit?.isRepo && projectGit.branch ? (
              <div className="composer-branch-switch" ref={branchMenuRef}>
                <button
                  type="button"
                  className="composer-workspace-item branch composer-branch-trigger"
                  onClick={() => void toggleBranchMenu()}
                  aria-haspopup="menu"
                  aria-expanded={branchMenuOpen}
                  title="切换 Git 分支"
                >
                  <GitFork size={12} />
                  <span className="name">{projectGit.branch}</span>
                  <ChevronDown size={10} className="composer-project-chevron" />
                </button>
                {branchMenuOpen ? (
                  <div className="composer-branch-menu" role="menu">
                    <div className="composer-project-menu-label">切换分支</div>
                    {branchesLoading ? (
                      <div className="composer-branch-note">加载分支…</div>
                    ) : null}
                    {branchError ? (
                      <div className="composer-branch-error">{branchError}</div>
                    ) : null}
                    <div className="composer-branch-list">
                      {!branchesLoading &&
                      branches.length === 0 &&
                      !branchError ? (
                        <div className="composer-branch-note">没有本地分支</div>
                      ) : null}
                      {branches.map((branch) => (
                        <button
                          type="button"
                          role="menuitem"
                          key={branch}
                          className={clsx(
                            "composer-project-option",
                            branch === projectGit.branch && "active",
                          )}
                          onClick={() => void switchBranch(branch)}
                          disabled={branchBusy}
                        >
                          <GitFork size={13} />
                          <span className="composer-project-option-meta">
                            <span className="n">{branch}</span>
                          </span>
                          {branch === projectGit.branch ? (
                            <Check size={11} className="composer-project-check" />
                          ) : null}
                        </button>
                      ))}
                    </div>
                    <div className="composer-project-menu-divider" />
                    <div className="composer-branch-create">
                      <input
                        className="composer-branch-input"
                        value={newBranch}
                        onChange={(event) => setNewBranch(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void createBranch();
                          }
                        }}
                        placeholder="新分支名"
                        disabled={branchBusy}
                        spellCheck={false}
                      />
                      <button
                        type="button"
                        className="btn xs"
                        onClick={() => void createBranch()}
                        disabled={!newBranch.trim() || branchBusy}
                      >
                        <Plus size={11} /> 新建
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          {balance && balance.providerId === provider?.id ? (
            <div className="composer-balance" ref={balanceRef}>
              <button
                type="button"
                className={clsx(
                  "composer-balance-trigger",
                  balanceOpen && "open",
                  !balance.available && "warn",
                )}
                onClick={() => {
                  setCacheOpen(false);
                  setContextOpen(false);
                  const opening = !balanceOpen;
                  setBalanceOpen(opening);
                  if (opening) void refreshBalance();
                }}
                aria-haspopup="dialog"
                aria-expanded={balanceOpen}
                title={`${balance.provider} 余额 ${formatMoney(balance.total, balance.currency)}`}
              >
                <Wallet size={11} />
                <span className="composer-balance-label">余额</span>
                <span className="composer-balance-value">
                  {formatMoney(balance.total, balance.currency)}
                </span>
              </button>
              {balanceOpen ? (
                <div
                  className="composer-balance-popover"
                  role="dialog"
                  aria-label="账户余额"
                >
                  <div className="composer-balance-head">
                    <span className="composer-balance-head-title">
                      <Wallet size={12} /> {balance.provider} 余额
                    </span>
                    <button
                      type="button"
                      className="composer-balance-refresh"
                      onClick={() => void refreshBalance()}
                      disabled={balanceLoading}
                      title="刷新余额"
                      aria-label="刷新余额"
                    >
                      {balanceLoading ? (
                        <span className="spinner" />
                      ) : (
                        <RefreshCw size={11} />
                      )}
                    </button>
                  </div>
                  <div
                    className={clsx(
                      "composer-balance-total",
                      !balance.available && "warn",
                    )}
                  >
                    {formatMoney(balance.total, balance.currency)}
                  </div>
                  <div className="composer-balance-state">
                    {balance.available ? "账户可用" : "账户不可用或已欠费"}
                  </div>
                  <div className="composer-balance-divider" />
                  <div className="composer-balance-row">
                    <span>赠送余额</span>
                    <span>{formatMoney(balance.granted, balance.currency)}</span>
                  </div>
                  <div className="composer-balance-row">
                    <span>充值余额</span>
                    <span>{formatMoney(balance.toppedUp, balance.currency)}</span>
                  </div>
                  <div className="composer-balance-foot">
                    <span>更新于 {relativeTime(balance.checkedAt) || "刚刚"}</span>
                    <span>密钥仅在本机使用</span>
                  </div>
                  {balanceError ? (
                    <div className="composer-balance-error">{balanceError}</div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="composer-status-right">
            <div className="composer-alerts">
              {chatProviders.length === 0 && !isImageCommand ? (
                <button
                  className="composer-alert"
                  onClick={() => setView("providers")}
                >
                  <AlertTriangle size={10} /> 未配置对话供应商
                </button>
              ) : null}
              {provider && !provider.hasKey && provider.protocol !== "ollama" ? (
                <span className="composer-alert warn">未设置 API Key</span>
              ) : null}
            </div>
            {usageStats && usageStats.requests > 0 ? (
              <div className="composer-cache-wrap" ref={cacheRef}>
                <button
                  type="button"
                  className={clsx("composer-cache", cacheOpen && "open")}
                  onClick={() => {
                    setContextOpen(false);
                    setBalanceOpen(false);
                    setCacheOpen((value) => !value);
                  }}
                  aria-haspopup="dialog"
                  aria-expanded={cacheOpen}
                  title="查看 Token 用量"
                >
                  <Database size={11} />
                  <span className="composer-cache-value">
                    {compactContext(cacheTotal)} tok
                  </span>
                  <span className="composer-cache-sep">·</span>
                  <span
                    className={clsx(
                      "composer-cache-rate",
                      cacheRate !== null && cacheRate >= 50 && "hot",
                    )}
                  >
                    缓存命中 {cacheRate === null ? "—" : `${cacheRate}%`}
                  </span>
                </button>
                {cacheOpen ? (
                  <div
                    className="composer-cache-popover"
                    role="dialog"
                    aria-label="Token 用量"
                  >
                    <div className="composer-cache-head">
                      <span className="composer-cache-head-title">
                        <Database size={12} /> Token 用量
                      </span>
                      <span className="composer-cache-head-total">
                        {fullTokens(cacheTotal)} tok
                      </span>
                    </div>
                    <div className="composer-cache-divider" />
                    <div className="composer-cache-row">
                      <span className="label">缓存命中</span>
                      <span
                        className={clsx(
                          "value",
                          cacheRate !== null && "hot",
                        )}
                      >
                        {cacheRate === null ? "—" : `${cacheRate}%`}
                      </span>
                    </div>
                    <div className="composer-cache-row">
                      <span className="label">未缓存输入</span>
                      <span className="value">
                        {fullTokens(cacheUncached)} tok
                      </span>
                    </div>
                    <div className="composer-cache-row">
                      <span className="label">缓存读取</span>
                      <span className="value">
                        {fullTokens(cacheRead)} tok
                      </span>
                    </div>
                    <div className="composer-cache-row">
                      <span className="label">输出</span>
                      <span className="value">
                        {fullTokens(usageStats.outputTokens)} tok
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
            {session ? (
              <div className="composer-context" ref={contextRef}>
                <button
                  type="button"
                  className="composer-context-trigger"
                  onClick={() => {
                    setCacheOpen(false);
                    setBalanceOpen(false);
                    setContextOpen((value) => !value);
                  }}
                  aria-expanded={contextOpen}
                  title="查看上下文估算"
                >
                  <span className="composer-context-track">
                    {contextSegments.map((segment) => (
                      <span
                        key={segment.key}
                        className={clsx("composer-context-fill", segment.key)}
                        style={{
                          width: `${Math.min(
                            100,
                            (segment.value / contextDenom) * 100,
                          )}%`,
                        }}
                      />
                    ))}
                  </span>
                  <span
                    className={clsx(
                      "composer-context-label",
                      contextPercent !== null &&
                        contextPercent > 100 &&
                        "over",
                    )}
                  >
                    {compactContext(contextTotal)}
                    {contextLimit !== null
                      ? ` / ${compactContext(contextLimit)}`
                      : " tok"}
                    {contextPercent !== null ? ` · ${contextPercent}%` : ""}
                  </span>
                </button>
                {contextOpen ? (
                  <div className="composer-context-popover">
                    <div className="composer-context-head">
                      <span>上下文</span>
                      <span
                        className={clsx(
                          "composer-context-total",
                          contextPercent !== null &&
                            contextPercent > 100 &&
                            "over",
                        )}
                      >
                        {compactContext(contextTotal)}
                        {contextLimit !== null
                          ? ` / ${compactContext(contextLimit)}`
                          : ""}
                        {contextPercent !== null
                          ? ` · ${contextPercent}%`
                          : ""}
                      </span>
                    </div>
                    <div className="composer-context-popbar">
                      {contextSegments.map((segment) => (
                        <span
                          key={segment.key}
                          className={clsx(
                            "composer-context-fill",
                            segment.key,
                          )}
                          style={{
                            width: `${Math.min(
                              100,
                              (segment.value / contextDenom) * 100,
                            )}%`,
                          }}
                        />
                      ))}
                    </div>
                    <div className="composer-context-row">
                      <span className="composer-context-dot system" />
                      <span className="label">系统提示</span>
                      <span className="value">
                        {compactContext(contextSystem)}
                      </span>
                    </div>
                    <div className="composer-context-row">
                      <span className="composer-context-dot history" />
                      <span className="label">消息</span>
                      <span className="value">
                        {compactContext(contextMessages)}
                      </span>
                    </div>
                    <div className="composer-context-row">
                      <span className="composer-context-dot tools" />
                      <span className="label">工具</span>
                      <span className="value">
                        {compactContext(contextTools)}
                      </span>
                    </div>
                    <div className="composer-context-row">
                      <span className="composer-context-dot draft" />
                      <span className="label">输入</span>
                      <span className="value">
                        {compactContext(contextDraft)}
                      </span>
                    </div>
                    {contextRemaining !== null ? (
                      <div className="composer-context-row">
                        <span className="composer-context-dot remaining" />
                        <span className="label">剩余容量</span>
                        <span className="value">
                          {compactContext(contextRemaining)}
                        </span>
                      </div>
                    ) : null}
                    <div className="composer-context-note">
                      {contextLoading ? "正在重新估算…" : "按下一次请求估算"}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ModelPicker({
  mode,
  providers,
  provider,
  model,
  open,
  rootRef,
  onToggle,
  onSelectModel,
  onManage,
}: {
  mode: "chat" | "agent";
  providers: Provider[];
  provider: Provider | null;
  model: string;
  open: boolean;
  rootRef: RefObject<HTMLDivElement | null>;
  onToggle: () => void;
  onSelectModel: (providerId: string, model: string) => void;
  onManage: () => void;
}) {
  const selected = provider?.models.find((item) => item.id === model) ?? null;
  const [browseId, setBrowseId] = useState<string>();
  const [query, setQuery] = useState("");
  const [routes, setRoutes] = useState<ModelEndpointView[] | null>(null);
  const [routeError, setRouteError] = useState(false);
  useEffect(() => {
    if (!open) { setQuery(""); setBrowseId(undefined); return; }
    let active = true;
    setRoutes(null);
    setRouteError(false);
    if (provider && model) void api.providerEndpoints(provider.id, model).then(rows => {
      if (active) setRoutes(rows);
    }).catch(() => { if (active) setRouteError(true); });
    return () => { active = false; };
  }, [open, provider, model]);
  const browsing = providers.find(p => p.id === browseId) ?? provider;
  const rows = useMemo(() => open ? pickerResults(providers, browsing?.id, query) : [], [open, providers, browsing?.id, query]);
  const route = routes?.find(r => r.model === model);
  const custom = Boolean(model) && browsing?.id === provider?.id && !selected && !query.trim();
  const displayModel = selected?.name ?? (model || "选择模型");

  return (
    <div className="model-picker" ref={rootRef}>
      <button
        type="button"
        className={clsx("model-trigger", open && "open")}
        onClick={onToggle}
        aria-expanded={open}
        title={
          provider
            ? `${provider.name} · ${selected?.name ?? model ?? "未选择模型"}`
            : "选择对话供应商与模型"
        }
      >
        <span className="provider-name">{provider?.name ?? "选择供应商"}</span>
        <span className="model-slash">/</span>
        <span className="model-name">{displayModel}</span>
        <ChevronDown size={12} />
      </button>
      {open ? (
        <div className="model-picker-pop">
          <div className="mp-head">
            <span className="t">PROVIDER / MODEL</span>
            <button type="button" className="mp-manage" onClick={onManage}>
              <Settings2 size={10} /> 管理供应商
            </button>
          </div>
          <label className="mp-search">
            <Search size={13} />
            <input autoFocus aria-label="搜索供应商或模型" placeholder="搜索所有供应商、模型名或 ID…" value={query}
              onChange={e => setQuery(e.target.value)} onKeyDown={e => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing && query.trim() && rows.length === 1 && !modelUnavailable(rows[0].model, mode)) {
                  e.preventDefault(); onSelectModel(rows[0].provider.id, rows[0].model.id);
                }
              }} />
          </label>
          <div className="mp-body">
            <div className="mp-providers">
              {providers.length === 0 ? (
                <div className="mp-empty">还没有可用的对话供应商</div>
              ) : null}
              {providers.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={clsx(
                    "mp-provider",
                    item.id === browsing?.id && !query.trim() && "active",
                  )}
                  onClick={() => { setBrowseId(item.id); setQuery(""); }}
                  title={item.baseUrl}
                >
                  <span className="mp-provider-name">{item.name}</span>
                  <span className="mp-provider-meta">
                    {providerProtocolLabel(item.protocol)}
                    {!item.hasKey && item.protocol !== "ollama"
                      ? " · 未设 KEY"
                      : ""}
                  </span>
                  {item.id === provider?.id ? (
                    <Check size={11} className="check" />
                  ) : null}
                </button>
              ))}
            </div>
            <div className="mp-models">
              <div className="mp-subhead">
                <span>{query.trim() ? "搜索结果" : browsing?.name ?? "模型"}</span>
                <span>{rows.length}</span>
              </div>
              {custom ? (
                <div className="mp-model active">
                  <span className="mp-model-main">
                    <span className="mp-model-name">{model}</span>
                    <span className="mp-model-id">自定义模型 ID</span>
                  </span>
                  <Check size={11} className="check" />
                </div>
              ) : null}
              {rows.length ? (
                rows.map(({ provider: owner, model: item }) => (
                  <button
                    type="button"
                    key={JSON.stringify([owner.id, item.id])}
                    className={clsx("mp-model", owner.id === provider?.id && item.id === model && "active")}
                    disabled={!!modelUnavailable(item, mode)}
                    onClick={() => onSelectModel(owner.id, item.id)}
                    title={modelUnavailable(item, mode) || item.id}
                  >
                    <span className="mp-model-main">
                      <span className="mp-model-name">{item.name}</span>
                      {query.trim() || item.id !== item.name ? (
                        <span className="mp-model-id">{query.trim() ? `${owner.name} · ` : ""}{item.id}</span>
                      ) : null}
                    </span>
                    <span className="mp-model-meta">
                      <span className="mp-model-flags">
                        {item.capabilities.vision !== "unsupported" ? (
                          <Eye size={9} aria-label="支持图片输入" />
                        ) : null}
                        {item.capabilities.reasoning !== "unsupported" ? (
                          <Brain size={9} aria-label="支持思考强度" />
                        ) : null}
                      </span>
                      {modelUnavailable(item, mode) || (item.contextLength ? `${compact(item.contextLength)} ctx` : "")}
                    </span>
                    {owner.id === provider?.id && item.id === model ? (
                      <Check size={11} className="check" />
                    ) : null}
                  </button>
                ))
              ) : (
                <div className="mp-empty">
                  {query.trim() ? "没有匹配的模型，试试供应商名称或模型 ID。" : browsing
                    ? "该供应商还没有模型，请先到供应商页添加。"
                    : "先选择一个供应商。"}
                </div>
              )}
            </div>
          </div>
          {provider && model ? <div className="mp-route" aria-live="polite" title={route ? routeExplanation(route) : undefined}>
            <strong>当前会话</strong><span>{provider.name} / {displayModel}</span>
            <small>{routeError ? "接口信息暂不可用" : !routes ? "读取接口…" :
              <>{route ? routeLabels[route.selection] ?? "历史检测" : "供应商默认"} · {providerProtocolLabel(route?.protocol ?? provider.protocol)}</>}</small>
            {route?.requestPath && <small className="mono" data-i18n-skip="true">POST /{route.requestPath}</small>}
          </div> : null}
        </div>
      ) : null}
    </div>
  );
}
