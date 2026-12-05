import { describe, expect, it } from "vitest";
import { inspectorRuns, agentState, isDoneStep } from "./taskInspector";
import type { SubagentRun, TaskDetail, TaskEvent } from "./types";

const run: SubagentRun = {
  id: "r",
  taskId: "parent",
  task: "Inspect changes",
  role: "reviewer",
  model: "model",
  providerId: "p",
  status: "completed",
  report: "Persisted report",
  rounds: 2,
  toolCalls: 3,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-02",
};
const event = (
  type: string,
  payload: Record<string, unknown>,
  taskId = "parent",
): TaskEvent => ({ id: 1, type, taskId, createdAt: "2026-01-02", payload });
const detail = (subagents: SubagentRun[], events: TaskEvent[]) =>
  ({ task: { id: "parent" }, subagents, events }) as TaskDetail;

describe("task inspector", () => {
  it("keeps saved outcomes when old events omit the report or arrive after completion", () => {
    const result = inspectorRuns(
      detail(
        [run],
        [
          event("SubagentCompleted", { runId: "r", status: "completed" }),
          event("SubagentStarted", { runId: "r" }),
        ],
      ),
      "completed",
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      status: "completed",
      report: "Persisted report",
      model: "model",
      rounds: 2,
    });
  });
  it("merges live completion, prioritises failures and ignores other tasks", () => {
    const result = inspectorRuns(
      detail(
        [{ ...run, status: "running", report: "draft" }],
        [
          event("SubagentCompleted", {
            runId: "r",
            report: "final",
            status: "completed",
            rounds: 3,
          }),
          event("SubagentCompleted", {
            runId: "f",
            status: "failed",
            error: "No result",
          }),
          event("SubagentStarted", { runId: "l", task: "Research" }),
          event("SubagentStarted", { runId: "other" }, "another"),
        ],
      ),
      "running",
    );
    expect(result.map((r) => r.id)).toEqual(["f", "l", "r"]);
    expect(result[2]).toMatchObject({ report: "final", rounds: 3 });
    expect(agentState(result[1], "interrupted")).toBe("unconfirmed");
  });
  it("counts only steps with a recorded completion", () => {
    expect(
      ["pending", "done", "in_progress", "completed", "failed"].filter(
        isDoneStep,
      ),
    ).toEqual(["done", "completed"]);
  });
});
