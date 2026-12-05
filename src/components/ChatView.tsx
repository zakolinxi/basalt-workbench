import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  CornerDownLeft,
  Pencil,
  Trash2,
  Zap,
} from "lucide-react";
import { useAppStore, currentProject, currentSession } from "../lib/store";
import { api } from "../lib/api";
import type { RunMetrics, TaskEvent } from "../lib/types";
import { Button, IconButton } from "./ui";
import { MessageItem, StreamingItem } from "./MessageItem";
import { TaskActivity, isTaskActivityEvent } from "./TaskActivity";
import { AgentRunStrip, AgentWelcome } from "./AgentConversation";
import { ApprovalPanel } from "./ApprovalPanel";
import { sessionTask, sessionApprovals } from "../lib/conversations";
import { Composer } from "./Composer";

function formatRunTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1).replace(/\.0$/, "")}s`;
}

function formatRunRate(tokens: number, durationMs: number): string {
  if (!Number.isFinite(tokens) || !Number.isFinite(durationMs) || durationMs <= 0) {
    return "";
  }
  return `${(tokens / (durationMs / 1000)).toFixed(1).replace(/\.0$/, "")}`;
}

export function ChatView() {
  const project = useAppStore(currentProject);
  const session = useAppStore(currentSession);
  const messages = useAppStore((state) => state.messages);
  const streams = useAppStore((state) => state.streams);
  const selectedTaskId = useAppStore(state=>state.activeTaskId);
  const activeChat = useAppStore((state) => state.activeChat);
  const allApprovals = useAppStore((state) => state.pendingApprovals);
  const providers = useAppStore((state) => state.providers);
  const setView = useAppStore((state) => state.setView);
  const retryChat = useAppStore((state) => state.retryChat);
  const resumeTask = useAppStore((state) => state.resumeTask);
  const tasks = useAppStore((state) => state.tasks);
  const queuedMessages = useAppStore((state) => state.queuedMessages);
  const removeQueuedMessage = useAppStore((state) => state.removeQueuedMessage);
  const editQueuedMessage = useAppStore((state) => state.editQueuedMessage);
  const interruptQueuedMessage = useAppStore(
    (state) => state.interruptQueuedMessage,
  );
  const task = useMemo(()=>sessionTask(tasks,session?.id??null,selectedTaskId),[tasks,session?.id,selectedTaskId]);
  const activeTaskId = task?.id ?? null;
  const taskDetail = useAppStore(s=>activeTaskId ? s.taskDetails[activeTaskId] : undefined);
  const pendingApprovals = useMemo(()=>sessionApprovals(allApprovals,tasks,session?.id??null),[allApprovals,tasks,session?.id]);
  const [away,setAway] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const queued = useMemo(
    () =>
      session
        ? queuedMessages.filter((item) => item.sessionId === session.id)
        : [],
    [queuedMessages, session?.id],
  );
  const [runMetrics, setRunMetrics] = useState<RunMetrics | null>(null);

  const currentStreams = useMemo(
    () =>
      Object.values(streams).filter(
        (stream) => stream.sessionId === session?.id,
      ),
    [session?.id, streams],
  );
  const streamLength = currentStreams.reduce((total, stream) => total + stream.text.length, 0);
  const eventCount = taskDetail?.events.length ?? 0;
  const chatProviders = providers.filter(
    (provider) => provider.category === "chat" && provider.enabled && !provider.isTemplate,
  );
  const lastMessage = messages[messages.length - 1];
  const canRetry =
    Boolean(lastMessage) &&
    lastMessage.role === "assistant" &&
    !lastMessage.taskId &&
    !activeChat;
  const taskStatus = task?.status ?? null;
  const taskActive = Boolean(
    taskStatus && ["queued", "running", "waitingApproval"].includes(taskStatus),
  );
  const streamActive = currentStreams.length > 0 || Boolean(activeChat && activeChat.sessionId === session?.id);
  const metricsTaskId =
    activeTaskId && lastMessage?.taskId === activeTaskId ? activeTaskId : null;
  const taskMessages = useMemo(
    () => (activeTaskId ? messages.filter((message) => message.taskId === activeTaskId) : []),
    [messages, activeTaskId],
  );
  const taskActivityEvents = useMemo(
    () => (taskDetail?.events ?? []).filter(isTaskActivityEvent),
    [taskDetail],
  );
  const activityByMessage = useMemo(() => {
    const map = new Map<string, TaskEvent[]>();
    if (!activeTaskId) return map;
    taskMessages.forEach((message, index) => {
      const next = taskMessages[index + 1];
      const slice = taskActivityEvents.filter(
        (event) =>
          event.createdAt >= message.createdAt &&
          (!next || event.createdAt < next.createdAt),
      );
      if (slice.length > 0) map.set(message.id, slice);
    });
    return map;
  }, [activeTaskId, taskMessages, taskActivityEvents]);
  const trailingActivity =
    taskMessages.length === 0 ? taskActivityEvents : [];
  const metricsForTask = Boolean(
    task && metricsTaskId && metricsTaskId === task.id,
  );
  const canResume = Boolean(
    task &&
      metricsForTask &&
      ["interrupted", "failed", "cancelled"].includes(task.status),
  );
  const runNotice =
    task && metricsForTask && !taskActive
      ? task.status === "failed"
        ? task.error || "任务失败"
        : task.status === "interrupted"
          ? "任务已中断，进度与变更已保留。"
          : task.status === "cancelled"
            ? "任务已取消。"
            : null
      : null;
  const showRunStats = Boolean(
    runMetrics &&
      runMetrics.outputTokens > 0 &&
      runMetrics.durationMs > 0 &&
      !taskActive &&
      !streamActive,
  );
  const metricsProvider = providers.find(
    (provider) => provider.id === runMetrics?.providerId,
  );
  const metricsModel =
    metricsProvider?.models.find((model) => model.id === runMetrics?.model)?.name ??
    runMetrics?.model ??
    "";

  useEffect(() => {
    if (!session?.id) {
      setRunMetrics(null);
      return;
    }
    if (taskActive || streamActive) {
      setRunMetrics(null);
      return;
    }
    setRunMetrics(null);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .runMetrics(session.id, metricsTaskId)
        .then((metrics) => {
          if (!cancelled) setRunMetrics(metrics);
        })
        .catch(() => {
          if (!cancelled) setRunMetrics(null);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    session?.id,
    metricsTaskId,
    taskActive,
    streamActive,
    messages.length,
  ]);

  useLayoutEffect(() => {
    stick.current = true;
    setAway(false);
    setRunMetrics(null);
  }, [session?.id]);

  useEffect(() => {
    if (lastMessage?.role === "user") { stick.current = true; setAway(false); const pane=scrollRef.current; if(pane)pane.scrollTop=pane.scrollHeight; }
  }, [lastMessage?.id, lastMessage?.role]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element || !stick.current) return;
    element.scrollTop = element.scrollHeight;
  }, [messages.length, streamLength, eventCount, activeTaskId, queued.length]);

  useEffect(() => {
    const element = scrollRef.current;
    const content = contentRef.current;
    if (!element || !content) return;
    const observer = new ResizeObserver(() => {
      if (stick.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [messages.length > 0 || currentStreams.length > 0 || Boolean(activeTaskId)]);

  const onScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    stick.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 90;
    setAway(!stick.current);
  };

  const prompt = (text: string, mode: "chat" | "agent") => {
    window.dispatchEvent(
      new CustomEvent("basalt:set-composer", { detail: { text, mode } }),
    );
  };

  const hasContent = messages.length > 0 || currentStreams.length > 0 || activeTaskId;

  return (
    <div className="chat-col agent-conversation">
      <div className="chat-scroll" ref={scrollRef} onScroll={onScroll}>
        {hasContent ? (
          <div className="messages" ref={contentRef}>
            {messages.map((message, index) => {
              const activity = activityByMessage.get(message.id);
              return (
                <MessageItem
                  key={message.id}
                  message={message}
                  canRetry={canRetry && index === messages.length - 1}
                  onRetry={() => void retryChat()}
                  footer={
                    activity ? <TaskActivity events={activity} /> : undefined
                  }
                />
              );
            })}
            {currentStreams.map((stream) => (
              <StreamingItem
                key={stream.messageId}
                text={stream.text}
                model={tasks.find(t=>t.id===stream.taskId)?.model ?? session?.model}
              />
            ))}
            {trailingActivity.length > 0 ? (
              <div className="trailing-task-activity">
                <TaskActivity events={trailingActivity} />
              </div>
            ) : null}
            <div ref={endRef} />
          </div>
        ) : (
          <AgentWelcome project={project?.name || "Basalt"} ready={!!chatProviders.length} onPrompt={prompt} onConfigure={()=>setView("providers")}/>
        )}
      </div>
      {away && hasContent && <div className="chat-jump"><button onClick={()=>{stick.current=true;setAway(false);const pane=scrollRef.current;if(pane)pane.scrollTop=pane.scrollHeight;}}><ArrowDown size={13}/>回到最新消息</button></div>}
      {taskActive && task && <AgentRunStrip task={task} waiting={pendingApprovals.some(a=>a.taskId===task.id)}/>}
      {runNotice || (showRunStats && runMetrics) ? (
        <div className="chat-runbar">
          <div className="run-footer">
            {runNotice ? <div className="run-notice">{runNotice}</div> : null}
            {showRunStats && runMetrics ? (
              <div className="run-stats">
                <span className="run-stats-model">{metricsModel}</span>
                <span className="run-stats-sep">·</span>
                <span className="run-stats-metric">
                  {formatRunTime(runMetrics.durationMs)}
                </span>
                <span className="run-stats-sep">·</span>
                <span className="run-stats-metric">
                  {formatRunRate(runMetrics.outputTokens, runMetrics.durationMs)} tok/s
                </span>
                {canResume && task ? (
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => void resumeTask(task.id)}
                  >
                    继续
                  </Button>
                ) : null}
              </div>
            ) : null}
            {canResume && task && !(showRunStats && runMetrics) ? (
              <div className="run-actions">
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => void resumeTask(task.id)}
                >
                  继续
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {queued.length > 0 ? (
        <div className="queued-bar" aria-label="排队消息">
          {queued.map((item, index) => (
            <div className="queued-item" key={item.id}>
              <CornerDownLeft size={12} className="queued-icon" />
              <span className="queued-order">{index + 1}</span>
              <span className="queued-text truncate">
                {item.text || item.attachments[0]?.name || "附件消息"}
              </span>
              <span className="queued-mode">
                {item.mode === "agent" ? "AGENT" : "CHAT"}
              </span>
              <button
                type="button"
                className="queued-action"
                onClick={() => void interruptQueuedMessage(item.id)}
                title="停止当前输出并立即发送"
              >
                <Zap size={10} /> 插话
              </button>
              <IconButton
                label="编辑排队消息"
                size="sm"
                onClick={() => editQueuedMessage(item.id)}
              >
                <Pencil size={11} />
              </IconButton>
              <IconButton
                label="删除排队消息"
                size="sm"
                onClick={() => removeQueuedMessage(item.id)}
              >
                <Trash2 size={11} />
              </IconButton>
            </div>
          ))}
        </div>
      ) : null}

      <div className="composer-wrap">
        {pendingApprovals.length>0 && <ApprovalPanel key={session?.id} requests={pendingApprovals} tasks={tasks}/>}
        <Composer />
      </div>
    </div>
  );
}
