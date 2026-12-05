import { useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import {
  Activity,
  Bot,
  Check,
  ChevronDown,
  Clock3,
  FolderOpen,
  FolderPlus,
  MessageSquare,
  Plus,
  Search,
  Pin,
  PinOff,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { currentProject, useAppStore } from "../lib/store";
import { pickAndAddProject } from "../lib/project";
import { relativeTime } from "../lib/format";
import { sidebarSections } from "../lib/conversations";
import { Button, useClickOutside } from "./ui";
import "./conversation.css";

type Removal = { kind: "project" | "session"; id: string; title: string };
const PIN_KEY = "basalt.sidebar.pinned.v1";
function readPins() {
  try {
    const rows: unknown = JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]");
    return new Set<string>(
      Array.isArray(rows)
        ? rows.filter((id): id is string => typeof id === "string")
        : [],
    );
  } catch {
    return new Set<string>();
  }
}
function RemoveDialog({
  item,
  cancel,
  confirm,
}: {
  item: Removal;
  cancel: () => void;
  confirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      className="sn-confirm"
      ref={ref}
      aria-labelledby="sn-confirm-title"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }}
    >
      <h2 id="sn-confirm-title">
        {item.kind === "project" ? "从工作区移除项目" : "删除会话"}
      </h2>
      <strong data-i18n-skip="true">{item.title}</strong>
      <p>
        {item.kind === "project"
          ? "磁盘上的项目文件不会被删除，之后可以重新添加。"
          : "将删除此会话的消息、任务与变更记录，不会删除磁盘文件。"}
      </p>
      <footer>
        <Button autoFocus onClick={cancel}>
          取消
        </Button>
        <Button variant="danger" onClick={confirm}>
          {item.kind === "project" ? "移除" : "删除"}
        </Button>
      </footer>
    </dialog>
  );
}
export function Sidebar() {
  const projects = useAppStore((s) => s.projects),
    sessions = useAppStore((s) => s.sessions),
    tasks = useAppStore((s) => s.tasks);
  const project = useAppStore(currentProject),
    currentId = useAppStore((s) => s.currentSessionId);
  const setCurrentProject = useAppStore((s) => s.setCurrentProject),
    newSession = useAppStore((s) => s.newSession),
    selectSession = useAppStore((s) => s.selectSession);
  const removeProject = useAppStore((s) => s.removeProject),
    deleteSession = useAppStore((s) => s.deleteSession),
    setView = useAppStore((s) => s.setView);
  const inWorkbench = useAppStore((s) => s.view === "workbench");
  const [pinned, setPinned] = useState(readPins);
  useEffect(() => {
    try {
      localStorage.setItem(PIN_KEY, JSON.stringify([...pinned]));
    } catch {
      /* Optional device preference. */
    }
  }, [pinned]);
  const togglePin = (id: string) =>
    setPinned((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const [query, setQuery] = useState(""),
    [focused, setFocused] = useState(false),
    [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<{
    kind: "project" | "session";
    id: string;
    title: string;
  } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useClickOutside<HTMLDivElement>(() => setOpen(false), open);
  useEffect(() => {
    setQuery("");
    setFocused(false);
    setOpen(false);
  }, [project?.id]);
  const { sections, work, activeCount, total } = useMemo(
    () =>
      sidebarSections(
        sessions,
        tasks,
        project?.id ?? null,
        query,
        focused,
        new Date(),
        pinned,
      ),
    [sessions, tasks, project?.id, query, focused, pinned],
  );
  const closeDrawer = () => useAppStore.getState().setWorkspaceDrawer(false);
  const chooseSession = (id: string) =>
    setView("workbench", () => {
      if (id !== currentId) void selectSession(id);
      closeDrawer();
    });
  return (
    <section className="sn-project-area" aria-label="工作区与会话">
      <div
        className="cs-workspaces"
        ref={menu}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpen(false);
            trigger.current?.focus();
          }
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
        }}
      >
        <span className="cs-kicker">当前项目</span>
        <button
          type="button"
          className="cs-project"
          ref={trigger}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label="切换工作区"
        >
          <span className="cs-folder">
            <FolderOpen size={17} />
          </span>
          <span>
            <strong data-i18n-skip={project ? "true" : undefined}>
              {project?.name ?? "选择工作区"}
            </strong>
            <small
              title={project?.path}
              data-i18n-skip={project ? "true" : undefined}
            >
              {project?.path ?? "添加项目目录"}
            </small>
          </span>
          <ChevronDown size={14} />
        </button>
        {open && (
          <div className="cs-projects">
            <div className="cs-project-list">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-current={p.id === project?.id ? "true" : undefined}
                  onClick={() => {
                    setOpen(false);
                    trigger.current?.focus();
                    if (p.id !== project?.id)
                      setView("workbench", () => void setCurrentProject(p.id));
                  }}
                >
                  <FolderOpen size={13} />
                  <span data-i18n-skip="true" title={p.path}>
                    {p.name}
                  </span>
                  {p.id === project?.id && <Check size={13} />}
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                setOpen(false);
                setView("workbench", () => {
                  closeDrawer();
                  void pickAndAddProject();
                });
              }}
            >
              <FolderPlus size={14} />
              添加项目目录
            </button>
            {project && (
              <button
                onClick={() => {
                  setOpen(false);
                  setConfirm({
                    kind: "project",
                    id: project.id,
                    title: project.name,
                  });
                }}
              >
                <Trash2 size={13} />
                移除当前项目
              </button>
            )}
          </div>
        )}
      </div>
      <div className="cs-actions">
        <button
          className="cs-new"
          onClick={() =>
            setView("workbench", () => {
              closeDrawer();
              void newSession();
            })
          }
          disabled={!project}
        >
          <Plus size={16} />
          <span>新建会话</span>
          {inWorkbench && <kbd>Ctrl N</kbd>}
        </button>
        <div className="cs-search">
          <Search size={14} />
          <input
            aria-label="搜索会话"
            placeholder="搜索会话或模型"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQuery("");
            }}
          />
          {query && (
            <button
              type="button"
              aria-label="清除搜索"
              onClick={() => setQuery("")}
            >
              <X size={12} />
            </button>
          )}
        </div>
        <div className="cs-filters" role="group" aria-label="会话筛选">
          <button aria-pressed={!focused} onClick={() => setFocused(false)}>
            全部会话 <b>{total}</b>
          </button>
          <button aria-pressed={focused} onClick={() => setFocused(true)}>
            <Activity size={11} />
            进行中 <b>{activeCount}</b>
          </button>
        </div>
      </div>
      <div className="cs-history">
        {sections.length ? (
          sections.map((g) => (
            <section key={g.label}>
              <h3>
                {g.label}
                <small>{g.items.length}</small>
              </h3>
              {g.items.map((s) => {
                const t = work.get(s.id);
                const Icon =
                  t?.status === "waitingApproval"
                    ? ShieldAlert
                    : t?.status === "queued"
                      ? Clock3
                      : t
                        ? Activity
                        : s.mode === "agent"
                          ? Bot
                          : MessageSquare;
                return (
                  <div
                    className="cs-thread"
                    key={s.id}
                    data-selected={inWorkbench && s.id === currentId}
                  >
                    <button
                      className="cs-thread-open"
                      type="button"
                      aria-current={
                        inWorkbench && s.id === currentId ? "page" : undefined
                      }
                      title={s.title}
                      onClick={() => chooseSession(s.id)}
                    >
                      <Icon size={14} className={`cs-${t?.status ?? "idle"}`} />
                      <span>
                        <strong data-i18n-skip="true">{s.title}</strong>
                        <small data-status={t?.status ?? "idle"}>
                          {t?.status === "waitingApproval"
                            ? "等待审批"
                            : t?.status === "running"
                              ? "Agent 正在执行"
                              : t
                                ? "任务排队中"
                                : relativeTime(s.updatedAt)}
                        </small>
                      </span>
                    </button>
                    <div
                      className="sn-row-actions"
                      data-pinned={pinned.has(s.id)}
                    >
                      <button
                        type="button"
                        className="sn-pin"
                        aria-label={pinned.has(s.id) ? "取消置顶" : "置顶会话"}
                        aria-pressed={pinned.has(s.id)}
                        title={pinned.has(s.id) ? "取消置顶" : "置顶会话"}
                        onClick={() => togglePin(s.id)}
                      >
                        {pinned.has(s.id) ? (
                          <PinOff size={12} />
                        ) : (
                          <Pin size={12} />
                        )}
                      </button>
                      <button
                        className="cs-delete"
                        aria-label={`删除会话：${s.title}`}
                        title="删除会话"
                        onClick={() =>
                          setConfirm({
                            kind: "session",
                            id: s.id,
                            title: s.title,
                          })
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          ))
        ) : (
          <div className="cs-empty">
            <MessageSquare size={17} />
            <span>
              {query
                ? "没有匹配的会话"
                : focused
                  ? "没有进行中的任务"
                  : "还没有会话"}
            </span>
            {query && <button onClick={() => setQuery("")}>清除搜索</button>}
          </div>
        )}
      </div>
      {confirm && (
        <RemoveDialog
          item={confirm}
          cancel={() => setConfirm(null)}
          confirm={() => {
            const item = confirm;
            setConfirm(null);
            if (item.kind === "project")
              setView("workbench", () => void removeProject(item.id));
            else
              void deleteSession(item.id).then(() => {
                if (
                  !useAppStore.getState().sessions.some((s) => s.id === item.id)
                )
                  setPinned((prev) => {
                    const next = new Set(prev);
                    next.delete(item.id);
                    return next;
                  });
              });
          }}
        />
      )}
    </section>
  );
}
