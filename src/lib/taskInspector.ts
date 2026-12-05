import type { SubagentRun, TaskDetail } from "./types";

export const isDoneStep = (status: string) =>
  status === "done" || status === "completed";
export const isLiveTask = (status: string) =>
  ["queued", "running", "waitingApproval"].includes(status);

export function planGroup(status: string) {
  if (status === "failed") return 0;
  if (status === "in_progress") return 1;
  return isDoneStep(status) ? 3 : 2;
}

export function agentState(run: SubagentRun, parentStatus: string) {
  if (run.status === "running" && !isLiveTask(parentStatus))
    return "unconfirmed";
  return run.status;
}

const priority: Record<string, number> = {
  failed: 0,
  interrupted: 0,
  unconfirmed: 0,
  running: 1,
  queued: 2,
  cancelled: 3,
  completed: 4,
};

// Persisted runs include reports that some older completion events omitted.
// Replay events for live updates and for databases with event-only history.
export function inspectorRuns(
  detail: TaskDetail | undefined,
  parentStatus: string,
): SubagentRun[] {
  if (!detail) return [];
  const taskId = detail.task.id;
  const runs = new Map(
    (detail.subagents ?? [])
      .filter((r) => r.taskId === taskId)
      .map((r) => [r.id, r]),
  );
  for (const event of detail.events ?? []) {
    if (
      event.taskId !== taskId ||
      !["SubagentStarted", "SubagentCompleted"].includes(event.type)
    )
      continue;
    const p = event.payload;
    if (typeof p?.runId !== "string" || !p.runId) continue;
    const prev = runs.get(p.runId);
    const finished = event.type === "SubagentCompleted";
    const terminal = prev && !["running", "queued"].includes(prev.status);
    // A late start must never replace a saved outcome. A final row is authoritative.
    const status = terminal
      ? prev.status
      : finished
        ? (p.status ?? "completed")
        : "running";
    runs.set(p.runId, {
      id: p.runId,
      taskId,
      status,
      task: prev?.task || p.task || "",
      role: prev?.role || p.role || "",
      model: prev?.model || p.model || "",
      providerId: prev?.providerId || p.providerId || "",
      createdAt: prev?.createdAt ?? event.createdAt,
      updatedAt: terminal ? prev.updatedAt : event.createdAt,
      report:
        (finished && !terminal && p.report) || prev?.report || p.report || null,
      error: prev?.error || p.error || null,
      rounds: Math.max(prev?.rounds ?? 0, Number(p.rounds) || 0),
      toolCalls: Math.max(prev?.toolCalls ?? 0, Number(p.toolCalls) || 0),
    });
  }
  return [...runs.values()].sort(
    (a, b) =>
      (priority[agentState(a, parentStatus)] ?? 2) -
        (priority[agentState(b, parentStatus)] ?? 2) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
}
