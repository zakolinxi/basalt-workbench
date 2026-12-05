import {
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { PanelRightClose } from "lucide-react";
import { useAppStore } from "../lib/store";
import { inspectorRuns, isLiveTask } from "../lib/taskInspector";
import { useNarrowSidebar } from "../lib/sidebarNavigation";
import { IconButton } from "./ui";
import { CodeView } from "./CodeView";
import { ChangesPanel } from "./ChangesPanel";
import { DiffView } from "./DiffView";
import { TaskRail, TaskReview } from "./TaskRail";
import "./inspector.css";

const tabs = [
  { id: "plan", name: "任务" },
  { id: "changes", name: "变更" },
  { id: "code", name: "代码" },
  { id: "diff", name: "Diff" },
] as const;

export function RightPanel({ style }: { style?: CSSProperties }) {
  const tab = useAppStore((s) => s.rightTab);
  const setTab = useAppStore((s) => s.setRightTab);
  const setLayout = useAppStore((s) => s.setLayout);
  const sessionId = useAppStore((s) => s.currentSessionId);
  const projectId = useAppStore((s) => s.currentProjectId);
  const activeId = useAppStore((s) => s.activeTaskId);
  const tasks = useAppStore((s) => s.tasks);
  const sessionTasks = useMemo(
    () =>
      tasks.filter(
        (t) => t.sessionId === sessionId && t.projectId === projectId,
      ),
    [tasks, sessionId, projectId],
  );
  const task = sessionTasks.find((t) => t.id === activeId);
  const detail = useAppStore((s) =>
    task ? s.taskDetails[task.id] : undefined,
  );
  const runs = useMemo(
    () => inspectorRuns(detail, task?.status ?? ""),
    [detail, task?.status],
  );
  const changes = useAppStore((s) => s.changes);
  const openFile = useAppStore((s) => s.openFile);
  const narrow = useNarrowSidebar();
  const nav = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!narrow) return;
    nav.current
      ?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
      ?.focus();
    return () =>
      document
        .querySelector<HTMLButtonElement>(
          '[aria-controls="workbench-inspector"]',
        )
        ?.focus();
  }, [narrow]);

  const navigate = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setTab(tabs[next].id);
    nav.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  };

  return (
    <aside
      className="right-panel wi-panel"
      id="workbench-inspector"
      aria-label="工作区详情"
      style={style}
      onKeyDown={(e) => {
        if (
          narrow &&
          e.key === "Escape" &&
          !e.defaultPrevented &&
          !document.querySelector('dialog[open], [aria-modal="true"]')
        ) {
          e.stopPropagation();
          setLayout({ rightCollapsed: true });
        }
      }}
    >
      <header className="wi-head">
        <div
          className="wi-tabs"
          role="tablist"
          aria-label="工作区详情"
          ref={nav}
        >
          {tabs.map(({ id, name }, i) => (
            <button
              key={id}
              role="tab"
              id={"wi-tab-" + id}
              aria-selected={tab === id}
              aria-controls="wi-content"
              tabIndex={tab === id ? 0 : -1}
              onKeyDown={(e) => navigate(e, i)}
              onClick={() => setTab(id)}
            >
              {name}
            </button>
          ))}
        </div>
        <IconButton
          label="收起右侧面板"
          onClick={() => setLayout({ rightCollapsed: true })}
        >
          <PanelRightClose size={17} />
        </IconButton>
      </header>
      <div
        id="wi-content"
        role="tabpanel"
        aria-labelledby={"wi-tab-" + tab}
        className="right-content wi-content"
      >
        <div className="wi-task-page" hidden={tab !== "plan"}>
          <TaskRail
            key={task?.id ?? sessionId}
            task={task}
            tasks={sessionTasks}
            loaded={!!detail}
            runs={runs}
          />
        </div>
        {tab === "changes" && (
          <>
            {task &&
              !isLiveTask(task.status) &&
              changes.some(
                (c) => c.taskId === task.id && c.projectId === projectId,
              ) && (
                <div className="wi-review">
                  <TaskReview key={task.id} task={task} />
                </div>
              )}
            <ChangesPanel key={projectId + ":" + activeId} />
          </>
        )}
        {(tab === "code" || openFile) && (
          <div className="wi-editor" hidden={tab !== "code"}>
            <CodeView />
          </div>
        )}
        {tab === "diff" && <DiffView />}
      </div>
    </aside>
  );
}
