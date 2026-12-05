import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { useAppStore as store } from "./store";
const req = (id: string) => ({
  taskId: "t",
  callId: id,
  toolCallId: id,
  args: {},
  name: "run_command",
  reason: "",
});
describe("single-operation approval", () => {
  beforeEach(() =>
    store.setState({
      pendingApprovals: [req("one"), req("other")],
      toasts: [],
    }),
  );
  afterEach(() => vi.restoreAllMocks());
  it.each([true, false])(
    "sends the chosen decision (%s) for exactly one call ID",
    async (flag) => {
      const send = vi.spyOn(api, "resolveApproval").mockResolvedValue(true);
      expect(await store.getState().resolveApproval("one", flag)).toBe(
        "resolved",
      );
      expect(send).toHaveBeenCalledExactlyOnceWith("one", flag);
      expect(store.getState().pendingApprovals.map((a) => a.callId)).toEqual([
        "other",
      ]);
    },
  );
  it("never presents an expired response as accepted", async () => {
    vi.spyOn(api, "resolveApproval").mockResolvedValue(false);
    expect(await store.getState().resolveApproval("one", true)).toBe("expired");
    expect(store.getState().toasts.at(-1)?.title).toBe("请求已失效");
  });
  it("keeps the exact request when transport fails", async () => {
    vi.spyOn(api, "resolveApproval").mockRejectedValue(Error("offline"));
    expect(await store.getState().resolveApproval("one", false)).toBe("error");
    expect(store.getState().pendingApprovals.map((a) => a.callId)).toEqual([
      "one",
      "other",
    ]);
  });
});
