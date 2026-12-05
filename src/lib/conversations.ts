import type { ApprovalRequest, Session, Task } from "./types";

export const activeTask = (t: Task) =>
  ["waitingApproval", "running", "queued"].includes(t.status);
const priority = (t: Task) =>
  t.status === "waitingApproval"
    ? 3
    : t.status === "running"
      ? 2
      : t.status === "queued"
        ? 1
        : 0;
export function sessionTask(
  tasks: Task[],
  sessionId: string | null,
  selected?: string | null,
) {
  const local = tasks.filter((t) => t.sessionId === sessionId);
  // An older completed run must not hide another run that's blocked on the user.
  return local.sort(
    (a, b) =>
      priority(b) - priority(a) ||
      Number(b.id === selected) - Number(a.id === selected) ||
      b.updatedAt.localeCompare(a.updatedAt),
  )[0];
}
export function sessionApprovals(
  pending: ApprovalRequest[],
  tasks: Task[],
  sessionId: string | null,
) {
  const ids = new Set(
    tasks.filter((t) => t.sessionId === sessionId).map((t) => t.id),
  );
  return pending.filter((a) => ids.has(a.taskId));
}
export function sidebarSections(
  sessions: Session[],
  tasks: Task[],
  projectId: string | null,
  query: string,
  focused: boolean,
  now = new Date(),
  pinned: ReadonlySet<string> = new Set(),
) {
  const work = new Map<string, Task>();
  for (const t of tasks) {
    if (!activeTask(t) || t.projectId !== projectId) continue;
    const old = work.get(t.sessionId);
    if (!old || priority(t) > priority(old)) work.set(t.sessionId, t);
  }
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const yesterday = new Date(midnight);
  yesterday.setDate(yesterday.getDate() - 1);
  const visible = sessions
    .filter((s) => (s.projectId ?? null) === projectId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const sections = ["活跃会话", "已置顶", "今天", "昨天", "更早"].map(
    (label) => ({
      label,
      items: [] as Session[],
    }),
  );
  let activeCount = 0;
  for (const s of visible) {
    const t = work.get(s.id);
    if (t) activeCount++;
    if (focused && !t) continue;
    const text = `${s.title} ${s.model ?? ""} ${t?.title ?? ""}`.toLowerCase();
    if (!terms.every((k) => text.includes(k))) continue;
    const ts = Date.parse(s.updatedAt);
    const index = t
      ? 0
      : pinned.has(s.id)
        ? 1
        : ts >= midnight.getTime()
          ? 2
          : ts >= yesterday.getTime()
            ? 3
            : 4;
    sections[index].items.push(s);
  }
  sections[0].items.sort(
    (a, b) => priority(work.get(b.id)!) - priority(work.get(a.id)!),
  );
  return {
    sections: sections.filter((s) => s.items.length),
    work,
    activeCount,
    total: visible.length,
  };
}
