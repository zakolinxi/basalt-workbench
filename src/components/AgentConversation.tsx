import { isDoneStep } from "../lib/taskInspector";
import {
  ArrowUpRight,
  Bot,
  Check,
  ChevronRight,
  Clock3,
  FileSearch,
  FlaskConical,
  FolderOpen,
  Image,
  ListChecks,
  MessageSquare,
  Network,
  Server,
  ShieldCheck,
} from "lucide-react";
import { Button } from "./ui";
import type { Task } from "../lib/types";

const starters = [
  {
    Icon: Network,
    label: "梳理项目",
    note: "入口、模块与依赖",
    mode: "agent",
    text: "请先阅读项目结构，说明入口文件、关键模块和依赖关系。先不要修改文件。",
  },
  {
    Icon: FileSearch,
    label: "审查变更",
    note: "检查当前 Git 差异",
    mode: "agent",
    text: "请检查当前 Git 变更，按影响范围列出风险，并说明如何验证。",
  },
  {
    Icon: FlaskConical,
    label: "补充测试",
    note: "从一个行为开始验证",
    mode: "agent",
    text: "请找出一个值得补充测试的行为，说明测试方案，再进行最小修改并验证。",
  },
] as const;
export function AgentWelcome({
  project,
  ready,
  onPrompt,
  onConfigure,
}: {
  project: string;
  ready: boolean;
  onPrompt: (s: string, mode: "agent" | "chat") => void;
  onConfigure: () => void;
}) {
  return (
    <div className="agent-welcome">
      <div className="aw-inner">
        <div className="aw-context">
          <FolderOpen size={13} />
          <span data-i18n-skip="true">{project}</span>
        </div>
        <h1>从哪里开始？</h1>
        <p>描述你想完成的改动，或从下面选一个起点。</p>
        <div className="aw-starters">
          {starters.map(({ Icon, label, note, mode, text }) => (
            <button
              type="button"
              key={label}
              onClick={() => onPrompt(text, mode)}
            >
              <span className="aw-icon">
                <Icon size={17} />
              </span>
              <span>
                <strong>{label}</strong>
                <small>{note}</small>
              </span>
              <ArrowUpRight size={13} />
            </button>
          ))}
        </div>
        <div className="aw-secondary">
          <button
            onClick={() =>
              onPrompt("解释一下这个项目的架构和主要入口。", "chat")
            }
          >
            <MessageSquare size={13} />
            与模型讨论
          </button>
          <button
            onClick={() =>
              onPrompt("/img 一张极简的黑白玄武岩纹理海报", "chat")
            }
          >
            <Image size={13} />
            对话内生图
          </button>
        </div>
        {!ready && (
          <div className="aw-setup">
            <Server size={15} />
            <span>开始前，请先配置对话供应商。</span>
            <Button size="xs" onClick={onConfigure}>
              配置供应商
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
export function AgentRunStrip({
  task,
  waiting,
}: {
  task: Task;
  waiting: boolean;
}) {
  const approval = waiting || task.status === "waitingApproval",
    queued = task.status === "queued";
  const plan = task.plan ?? [];
  const done = plan.filter((s) => isDoneStep(s.status)).length;
  const next = plan.find((s) => s.status === "in_progress");
  return (
    <div
      className="agent-runstrip"
      data-state={approval ? "waiting" : queued ? "queued" : "running"}
    >
      <div className="agent-runline">
        <span className="agent-run-icon">
          {approval ? (
            <ShieldCheck size={15} />
          ) : queued ? (
            <Clock3 size={15} />
          ) : (
            <Bot size={15} />
          )}
        </span>
        <strong role="status">
          {approval ? "等待你的审批" : queued ? "任务排队中" : "Agent 正在执行"}
        </strong>
        <span
          className="agent-runtitle"
          data-i18n-skip="true"
          title={task.title}
        >
          {next?.title || task.title}
        </span>
      </div>
      {plan.length > 0 && (
        <details key={task.id} className="agent-plan">
          <summary>
            <ListChecks size={13} />
            任务计划{" "}
            <b>
              {done}/{plan.length}
            </b>
            <ChevronRight size={12} />
          </summary>
          <ol>
            {plan.map((s, i) => (
              <li key={i} data-state={s.status}>
                <span>
                  {isDoneStep(s.status) ? <Check size={11} /> : String(i + 1)}
                </span>
                <div data-i18n-skip="true">{s.title}</div>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
