import { useState, type ReactNode } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleDot,
  GitBranch,
  ListChecks,
  ScanEye,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { useAppStore } from "../lib/store";
import {
  agentState,
  isDoneStep,
  isLiveTask,
  planGroup,
} from "../lib/taskInspector";
import type { SubagentRun, Task, TaskStep } from "../lib/types";
import { Markdown } from "./Markdown";
import { Button, Modal, TaskStatusBadge } from "./ui";

const runLabels: Record<string, string> = {
  failed: "失败",
  interrupted: "已中断",
  unconfirmed: "未记录结束状态",
  running: "执行中",
  queued: "排队中",
  cancelled: "已取消",
  completed: "已完成",
};
const roles: Record<string, string> = {
  researcher: "研究",
  reviewer: "审查",
  planner: "规划",
};
const statusLabels = ["需要处理", "进行中", "待处理", "已完成"];
type Entry = { step: TaskStep; index: number };

function Sort({
  sequence,
  change,
  chronological,
  label,
}: {
  sequence: boolean;
  change: (v: boolean) => void;
  chronological: string;
  label: string;
}) {
  return (
    <label className="wi-sort">
      <SlidersHorizontal size={12} />
      <span>{sequence ? chronological : "按状态"}</span>
      <ChevronDown size={11} />
      <select
        aria-label={label}
        value={sequence ? "sequence" : "state"}
        onChange={(e) => change(e.target.value === "sequence")}
      >
        <option value="state">按状态</option>
        <option value="sequence">{chronological}</option>
      </select>
    </label>
  );
}

function Section({
  title,
  accessory,
  children,
}: {
  title: string;
  accessory?: ReactNode;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(true);
  return (
    <section className="wi-section">
      <header>
        <h3>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            <ChevronRight size={14} />
            {title}
          </button>
        </h3>
        {accessory}
      </header>
      <div hidden={!expanded}>{children}</div>
    </section>
  );
}

function Steps({ entries, ended }: { entries: Entry[]; ended: boolean }) {
  return (
    <ol className="wi-steps">
      {entries.map(({ step, index }) => {
        const group = planGroup(step.status),
          Icon = [AlertCircle, CircleDot, Circle, Check][group];
        const status =
          group === 1 && ended ? "结束时进行中" : statusLabels[group];
        return (
          <li key={index} value={index + 1} data-group={group}>
            <span className="wi-node" role="img" aria-label={status}>
              <Icon size={15} />
            </span>
            <div className="wi-step-copy">
              <div>
                <strong data-i18n-skip>{step.title}</strong>
                {group < 2 && <small>{status}</small>}
              </div>
              {step.detail && <p data-i18n-skip>{step.detail}</p>}
            </div>
            <span className="wi-step-no" title="计划序号">
              {String(index + 1).padStart(2, "0")}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Plan({ task }: { task: Task }) {
  const [sequence, setSequence] = useState(false);
  const entries = (task.plan ?? []).map((step, index) => ({ step, index }));
  const done = entries.filter((e) => isDoneStep(e.step.status));
  const remaining = entries
    .filter((e) => !isDoneStep(e.step.status))
    .sort((a, b) => planGroup(a.step.status) - planGroup(b.step.status));
  return (
    <Section
      title="待办清单"
      accessory={
        entries.length > 1 && (
          <Sort
            label="待办排列方式"
            sequence={sequence}
            change={setSequence}
            chronological="计划顺序"
          />
        )
      }
    >
      {entries.length === 0 ? (
        <p className="wi-empty">这个任务还没有待办步骤</p>
      ) : (
        <>
          <div className="wi-progress">
            <progress
              aria-label="待办进度"
              value={done.length}
              max={entries.length}
            />
            <span>
              {done.length} / {entries.length}
            </span>
            <span>已完成</span>
          </div>
          <Steps
            entries={sequence ? entries : remaining}
            ended={!isLiveTask(task.status)}
          />
          {!sequence && done.length > 0 && (
            <details className="wi-completed">
              <summary>
                <ChevronRight size={12} />
                <span>已完成</span>
                <small>{done.length}</small>
              </summary>
              <Steps entries={done} ended={!isLiveTask(task.status)} />
            </details>
          )}
        </>
      )}
    </Section>
  );
}

function Agents({
  runs,
  task,
  loaded,
}: {
  runs: SubagentRun[];
  task: Task;
  loaded: boolean;
}) {
  const [sequence, setSequence] = useState(false),
    [busy, setBusy] = useState(false);
  const refresh = useAppStore((s) => s.refreshTaskDetail);
  const [reading, setReading] = useState<Set<string>>(() => new Set());
  const sorted = sequence
    ? [...runs].sort(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      )
    : runs;
  return (
    <Section
      title="子代理"
      accessory={
        runs.length > 1 && (
          <Sort
            label="子代理排列方式"
            sequence={sequence}
            change={setSequence}
            chronological="启动顺序"
          />
        )
      }
    >
      {!loaded ? (
        <div className="wi-empty">
          子代理记录尚未载入{" "}
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await refresh(task.id);
              } finally {
                setBusy(false);
              }
            }}
          >
            刷新
          </Button>
        </div>
      ) : !runs.length ? (
        <p className="wi-empty">这个任务没有子代理记录</p>
      ) : (
        sorted.map((run) => {
          const state = agentState(run, task.status);
          const Icon =
            run.role === "researcher"
              ? Search
              : run.role === "reviewer"
                ? ScanEye
                : GitBranch;
          return (
            <details
              className="wi-agent"
              key={run.id}
              data-state={state}
              onToggle={(e) => {
                const open = e.currentTarget.open;
                setReading((prev) => {
                  const next = new Set(prev);
                  if (open) next.add(run.id);
                  else next.delete(run.id);
                  return next;
                });
              }}
            >
              <summary>
                <span className="wi-avatar">
                  <Icon size={17} />
                </span>
                <span className="wi-agent-titles">
                  <strong data-i18n-skip>{run.task}</strong>
                  <span>
                    <span>{roles[run.role] || run.role || "子代理"}</span>
                    <i aria-hidden="true">·</i>
                    <span className="wi-state">
                      {runLabels[state] || state}
                    </span>
                  </span>
                </span>
                <ChevronRight className="wi-chevron" size={13} />
              </summary>
              <div className="wi-agent-body">
                <div className="wi-meta">
                  {run.model && <code data-i18n-skip>{run.model}</code>}
                  {(!isLiveTask(state) || run.rounds > 0) && (
                    <span>{run.rounds} 轮</span>
                  )}
                  {(!isLiveTask(state) || run.toolCalls > 0) && (
                    <span>{run.toolCalls} 次工具调用</span>
                  )}
                </div>
                {run.error && (
                  <p className="wi-error" data-i18n-skip>
                    {run.error}
                  </p>
                )}
                {run.report ? (
                  <div className="wi-report">
                    {reading.has(run.id) && <Markdown content={run.report} />}
                  </div>
                ) : (
                  !run.error && (
                    <p>
                      {state === "running"
                        ? "完成后将在这里显示报告"
                        : "没有返回报告"}
                    </p>
                  )
                )}
              </div>
            </details>
          );
        })
      )}
    </Section>
  );
}

export function TaskRail({
  task,
  tasks,
  runs,
  loaded,
}: {
  task?: Task;
  tasks: Task[];
  runs: SubagentRun[];
  loaded: boolean;
}) {
  const selectTask = useAppStore((s) => s.selectTask);
  if (!task)
    return (
      <div className="wi-scroll">
        <div className="wi-no-task">
          <ListChecks size={23} />
          <p>{tasks.length ? "选择要查看的任务" : "当前会话还没有任务"}</p>
          {tasks.map((t) => (
            <Button key={t.id} onClick={() => void selectTask(t.id)}>
              <span data-i18n-skip>{t.title}</span>
            </Button>
          ))}
        </div>
      </div>
    );
  return (
    <div className="wi-scroll">
      <header className="wi-task">
        <TaskStatusBadge status={task.status} />
        <div>
          <h2 data-i18n-skip>{task.title}</h2>
          {tasks.length > 1 && (
            <label className="wi-switch">
              <ChevronDown size={16} />
              <select
                aria-label="切换任务"
                value={task.id}
                onChange={(e) => void selectTask(e.target.value)}
              >
                {tasks.map((t) => (
                  <option key={t.id} value={t.id} data-i18n-skip>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </header>
      <Plan task={task} />
      <Agents runs={runs} task={task} loaded={loaded} />
    </div>
  );
}

// The review action belongs with the change list and is always explicitly initiated.
export function TaskReview({ task }: { task: Task }) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const [report, setReport] = useState(""),
    [error, setError] = useState("");
  const review = async () => {
    if (busy) return;
    setBusy(true);
    setOpen(true);
    setReport("");
    setError("");
    try {
      setReport(await api.reviewTask(task.id));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        size="sm"
        onClick={() => (report || busy ? setOpen(true) : void review())}
      >
        AI 审查
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={task.title}
        size="lg"
        footer={
          <Button disabled={busy} onClick={() => void review()}>
            重新审查
          </Button>
        }
      >
        {busy ? (
          <p>正在请求审查模型…</p>
        ) : error ? (
          <p className="wi-error">{error}</p>
        ) : (
          <Markdown content={report} />
        )}
      </Modal>
    </>
  );
}
