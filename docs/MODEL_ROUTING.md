# 对话模型与协议路由

## 两步选择

1. **选供应商和模型。** 点击输入框的模型名，或输入 `/model` 后按回车。无搜索词时展示正在浏览的供应商；搜索会同时匹配所有启用的对话供应商、模型名和 ID。浏览不会改动会话。只有选中模型才保存供应商和模型这一对值。新会话尚未选择时使用当前模式的默认路由；已保存的会话选择优先。
2. **选该模型使用的接口。** 输入框菜单的「当前会话」显示生效协议和来源。到「供应商 → 模型卡片」可以修改策略。图像协议独立配置，不参与对话检测。

## 同一网关按模型选择协议

在「供应商 → 连接配置」选择 Chat Completions 或 Responses 为默认协议，展开 **多协议网关**，只勾选当前 Base URL、当前密钥实际可用的协议，保存。默认协议不可取消。「预览模型路由」接受尚未加入模型目录的 ID；预览只访问本地桌面 RPC，不读取密钥、不发送探针或会话内容。手机连接旧桌面时先升级电脑端。

假设默认 Chat，网关在同一版本路径下也提供 Responses、Messages 和 Gemini：

| 模型 ID | 自动选择 | 原因 |
| --- | --- | --- |
| `openai/gpt-5.1-codex` | `responses` | 已识别的模型家族，且协议已启用。请求中的 ID 保持原样。 |
| `anthropic/claude-sonnet-4` | `messages` | 同一网关的 Messages；使用原生 `x-api-key` 认证。 |
| `models/gemini-2.5-flash` | `models/gemini-2.5-flash:generateContent` 或流式方法 | 标准 Gemini 资源名；使用 `x-goog-api-key`。 |
| `google/gemini-custom` | 默认 Chat | 不能原样作为 Gemini 的单段模型资源名，不擅自剥掉网关命名空间。 |
| `our-production-alias`、`not-gpt-5` | 默认 Chat | 任意包含某个品牌的字符串不是协议证据。需要时可按单个模型固定。 |

每个协议沿用 **同一个规范化 Base URL**；只变请求路径、认证头和协议数据格式。如果供应商要求不同的 base 路径、另一个主机、不同认证方式或独立密钥，请建独立配置。本功能不是代理服务器，也不替换你的网关。模型目录仍使用供应商默认协议，不额外请求多个目录。

### 执行与检测不是一回事

1. 聊天和 Agent 共用后端决策器：**允许范围内的模型固定 → 此供应商/模型的有效检测记录 → 可用的模型家族建议 → 配置的默认协议**。匹配只识别有边界的家族名和受支持的命名空间。不会把 `gpt-50` 当成 `gpt-5`。
2. 默认不开多协议模式；旧库迁移为空列表。第三方兼容接口继续按配置执行，不因一个 Claude/Gemini 名字而改变认证头。OpenAI 官方 HTTPS `/v1` 的已知推理模型仍可优先 Responses。Ollama、单协议原生服务及图像配置彼此独立。
3. 菜单和模型卡片显示此次将使用的 POST 路径以及来源；预览中的「手动检测顺序」只说明**点击检测**会尝试的协议，不是对话失败后的自动重发顺序。模型固定时只测一个；自动模式最多两个，首选成功立即停止。
4. 检测使用不含历史、附件、工具的短请求，非流式，输出上限 32 tokens，可能计费。检测只在找不到端点、协议/响应不兼容等情况下尝试备用协议。明确的模型不存在、认证失败、限流、超时或一般参数错误不会为了探测再请求一次；失败不覆盖成功记录。更改地址、密钥、协议声明或自定义头/参数会清理原记录。普通对话没有额外探针。
5. 模型服务请求拒绝跨源 HTTP 重定向（含端口或 scheme 变化），不把协议认证头带给新站点。Agent 在「故障恢复」中由用户另行配置的重试/备用供应商是独立机制。

### 实现与参考

`src-tauri/src/providers/routing.rs` 是 Basalt 的独立纯决策器；不接触 DB、密钥或 HTTP。`optimize.rs` 绑定检测证据与适配器。相对路径生成同时用于请求和预览，不在前端重写路由表。

本轮只参考以下设计思路，没有复制第三方网关实现、引入代理进程或执行仓库脚本：

- [Portkey Gateway 的 ProviderContext](https://github.com/Portkey-AI/gateway/blob/669825cbe89ee51569918b8f78a9db486fd69dd4/src/handlers/services/providerContext.ts)：比较适配器和编排的职责；Basalt 使用有界的本地计划，而非递归目标选择。
- [API Integration](https://github.com/loginvijayan/ai-agent-skills/blob/ce4ac64828e61e97d9289fbb4791fa72df768d42/skills/api-integration/SKILL.md)：在内部接口隔离协议体和认证细节。
- [NEBULIS API Design](https://github.com/NEBULIS-Lab/skills_lib/blob/630c02d1367b031be735d1155e456f75d286ebee/refskills/Plugins-agents/plugins/backend-development/skills/api-design-principles/SKILL.md)：采用稳定的决策原因和向后兼容的可选 RPC 字段。
- [Speakeasy SDK Testing](https://github.com/speakeasy-api/sdk-generation-skills/blob/d2eab5991ef881b39a26ab47432cf273c2c1abb5/skills/setup-sdk-testing/SKILL.md)：使用回环 HTTP 服务验证实际请求，不以模拟 UI 替代协议测试。提供的单数仓库名返回 404，这里引用可访问的复数仓库。

以上描述适用于 Rust 桌面运行时及连接该桌面的手机端。独立 Go 版 `basalt-tui` 有自己的请求客户端，本次未更改它的协议选择。

## 不启动桌面的离线检查

Windows 便携版也可直接计算一组假定配置。下面的命令只输出 JSON，不打开窗口、不读数据库、不查询密钥，也不发送 HTTP：

```powershell
.\Basalt.exe --explain-gateway anthropic/claude-demo openai_chat openai_responses anthropic | Out-Host
```

第一个参数是模型 ID，第二个是默认协议，其余是额外允许的协议。这个例子输出 `protocol: anthropic`、相对 Base URL 的 `requestPath: messages`、`verified: false`；它不使用应用内已经保存的固定选择和实测缓存。要预览实际保存的配置，请用应用内预览。
