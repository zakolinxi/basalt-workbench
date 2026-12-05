import type { ReasoningEffort } from "./types";

export const REASONING_OPTIONS: {
  value: ReasoningEffort;
  label: string;
  description: string;
}[] = [
  {
    value: "auto",
    label: "自动",
    description: "使用服务端默认值，不发送思考强度参数",
  },
  {
    value: "off",
    label: "关闭",
    description: "尽可能关闭推理；不支持关闭的模型会忽略",
  },
  { value: "minimal", label: "极低", description: "最少思考，适合简单问答" },
  { value: "low", label: "低", description: "快速回答，减少思考开销" },
  { value: "medium", label: "中", description: "速度与推理深度平衡" },
  { value: "high", label: "高", description: "更多思考预算，适合复杂任务" },
  { value: "xhigh", label: "极高", description: "更高的推理预算" },
  { value: "max", label: "最大", description: "使用模型原生最高档" },
  {
    value: "ultra",
    label: "Ultra",
    description: "最高档；协议不支持时取该协议最高档",
  },
];

export const isReasoningEffort = (value: unknown): value is ReasoningEffort =>
  REASONING_OPTIONS.some((option) => option.value === value);
