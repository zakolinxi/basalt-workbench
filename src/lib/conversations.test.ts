import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { useAppStore as store } from "./store";
import {
  sessionTask,
  sessionApprovals,
  sidebarSections,
} from "./conversations";
import { REASONING_OPTIONS, isReasoningEffort } from "./reasoning";
import type { ApprovalRequest, Session, Task, TaskStatus } from "./types";
const now = new Date(2026, 0, 2, 14);
const day = (n: number) => new Date(2026, 0, 2 - n, 10).toISOString();
const session = (id: string, d = 0, projectId = "p"): Session => ({
  id,
  projectId,
  title: `Session ${id}`,
  mode: "agent",
  model: "Atlas",
  reasoningEffort: "low",
  createdAt: day(d),
  updatedAt: day(d),
});
const task = (id: string, sessionId: string, status: TaskStatus): Task => ({
  id,
  sessionId,
  projectId: "p",
  status,
  title: id,
  goal: "",
  model: "Atlas",
  providerId: "service",
  createdAt: day(0),
  updatedAt: day(0),
  plan: [],
});
const pending = (id: string) =>
  ({
    taskId: id,
    callId: id,
    name: "write_file",
    reason: "",
    toolCallId: id,
    args: {},
  }) satisfies ApprovalRequest;
afterEach(() => vi.restoreAllMocks());
describe("conversation navigation", () => {
  it("separates project history by local calendar dates across the year boundary", () => {
    const r = sidebarSections(
      [
        session("old", 3),
        session("now"),
        session("else", 0, "q"),
        session("yesterday", 1),
      ],
      [],
      "p",
      "",
      false,
      now,
    );
    expect(r.total).toBe(3);
    expect(r.sections.map((g) => [g.label, g.items[0].id])).toEqual([
      ["今天", "now"],
      ["昨天", "yesterday"],
      ["更早", "old"],
    ]);
  });
  it("prioritizes pending approvals over running and queued sessions", () => {
    const r = sidebarSections(
      [session("wait", 1), session("go"), session("idle")],
      [
        task("q", "wait", "queued"),
        task("w", "wait", "waitingApproval"),
        task("r", "go", "running"),
      ],
      "p",
      "",
      true,
      now,
    );
    expect(r.activeCount).toBe(2);
    expect(r.sections.flatMap((g) => g.items.map((s) => s.id))).toEqual([
      "wait",
      "go",
    ]);
    expect(r.work.get("wait")?.id).toBe("w");
  });
  it("keeps active sessions ahead of pins, without duplicates or pins from other projects", () => {
    const sessions=[session("waiting",1),session("reference",3),session("recent"),session("other",0,"q")];
    const tasks=[task("need-review","waiting","waitingApproval")];
    const pins=new Set(["waiting","reference","other"]);
    const all=sidebarSections(sessions,tasks,"p","",false,now,pins);
    expect(all.sections.map(g=>[g.label,g.items.map(s=>s.id)])).toEqual([
      ["活跃会话",["waiting"]],["已置顶",["reference"]],["今天",["recent"]],
    ]);
    expect(sidebarSections(sessions,tasks,"p","reference",true,now,pins).sections).toEqual([]);
  });
  it("matches the model and current task as well as the title", () => {
    const r = sidebarSections(
      [session("one"), session("two")],
      [task("audit", "two", "running")],
      "p",
      "ATLAS audit",
      false,
      now,
    );
    expect(r.sections.flatMap((g) => g.items.map((s) => s.id))).toEqual([
      "two",
    ]);
  });
  it("never exposes approvals from another session, even with no selection", () => {
    const tasks = [
      task("a", "one", "waitingApproval"),
      task("b", "two", "waitingApproval"),
    ];
    const pendingRows = [pending("b"), pending("unknown"), pending("a")];
    expect(
      sessionApprovals(pendingRows, tasks, "one").map((a) => a.callId),
    ).toEqual(["a"]);
    expect(sessionApprovals(pendingRows, tasks, null)).toEqual([]);
  });
  it("a selected completed task cannot hide an active one, nor cross sessions", () => {
    const tasks = [
      task("old", "one", "completed"),
      task("busy", "one", "running"),
      task("else", "two", "waitingApproval"),
    ];
    expect(sessionTask(tasks, "one", "old")?.id).toBe("busy");
    expect(sessionTask(tasks, "two", "busy")?.id).toBe("else");
    expect(sessionTask(tasks, null)).toBeUndefined();
  });
});
describe("reasoning preferences", () => {
  it("retains auto plus all eight explicit effort values", () => {
    expect(REASONING_OPTIONS.map((o) => o.value)).toEqual([
      "auto",
      "off",
      "minimal",
      "low",
      "medium",
      "high",
      "xhigh",
      "max",
      "ultra",
    ]);
    expect(isReasoningEffort(null)).toBe(false);
  });
  it("serializes rapid edits and restores the last confirmed choice on failure", async () => {
    const row = session("s");
    store.setState({ sessions: [row], currentSessionId: row.id });
    const write = vi
      .spyOn(api, "sessionUpdate")
      .mockResolvedValueOnce({ ...row, reasoningEffort: "medium" })
      .mockRejectedValueOnce(new Error("offline"));
    const first = store.getState().updateSessionReasoning("medium");
    const second = store.getState().updateSessionReasoning("ultra");
    expect(store.getState().sessions[0].reasoningEffort).toBe("ultra");
    await Promise.all([first, second]);
    expect(write.mock.calls.map((c) => c[1].reasoningEffort)).toEqual([
      "medium",
      "ultra",
    ]);
    expect(store.getState().sessions[0].reasoningEffort).toBe("medium");
    expect(store.getState().toasts.at(-1)?.title).toBe("思考强度保存失败");
  });
});
