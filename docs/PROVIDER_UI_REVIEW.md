# 供应商界面：从保存连接到首次读取目录

## 设计取舍

Basalt 是操作型的工程工作台，保留原有的排版、主题变量及 Windows/Tauri 窗口行为，不复制其他平台的窗口外观。此次只修改供应商配置流程。下列链接固定到本轮实际查阅的版本，便于下轮复查；未安装第三方工具或运行仓库中的脚本。

| 参考 | 采用的做法 | 在 Basalt 中如何检查 |
| --- | --- | --- |
| [Apple Design：侧边栏](https://github.com/dickwu/apple-design-skill/blob/f3379aca87f2c25ce934a121aefc7c1d2e8b0cdb/references/hig/sidebars.md) | 按可用空间选择导航结构；将平台习惯转为操作原则 | 宽屏并排比较配置，窄屏在列表和详情间切换；返回列表不会清空编辑中的配置。 |
| [Impeccable：clarify](https://github.com/pbakaus/impeccable/blob/fd00b34ef636a3b69b82e500b18370664dc9274e/.agents/skills/impeccable/reference/clarify.md) | 操作名要对应真实结果；常见失败应带修复动作 | 「保存配置」只保存，「读取模型目录」只读目录；401/403 可跳到密钥输入框。读取成功不声明模型能力已验证。 |
| [Frontend Agent Skills：forms-inputs-checkout](https://github.com/hueyexe/frontend-agent-skills/blob/2841c079dd8a9c634882227194dc42e25227710d/forms-inputs-checkout/SKILL.md) | 把进阶字段和常用字段分开，保留标签和草稿，将焦点移至出错字段 | 分区切换不重置表单；无效 JSON 定位到具体输入；跳往其他配置或全局页面时可以取消放弃。 |
| [Agent Skills：browser-testing-with-devtools](https://github.com/addyosmani/agent-skills/blob/57d90c8b288b6d87787e6451f24af6e095ef4488/skills/browser-testing-with-devtools/SKILL.md) | 用真实浏览器验证交互、焦点、尺寸与渲染，而不是仅看构建结果 | 利用项目已有的 headless Edge 测试器检查桌面、手机及截图；不读取用户浏览器会话。 |
| [Speakeasy：setup-sdk-testing](https://github.com/speakeasy-api/sdk-generation-skills/blob/d2eab5991ef881b39a26ab47432cf273c2c1abb5/skills/setup-sdk-testing/SKILL.md) | 将成功、失败和连续操作作为接口契约的一部分测试 | 保留真实 RPC 封装，模拟响应验证方法、凭据传递、providerId、空目录和迟到结果。Basalt 使用自有 Tauri/RPC 客户端，不引入 SDK 生成器或伪造 OpenAPI 规范。 |

## 接口契约

`provider_test` 的顶层 RPC `ok` 表示命令是否完成；返回数据的 `ok` 表示目录读取是否成功，两者不等价。新增可选 `httpStatus` 和 `discoveredCount`，旧桌面不提供时显示一般提示，不从第三方错误文案猜测状态。`discoveredCount` 指本次解析返回的数量，不是本地已经保存的模型数。原生端不将供应商原始错误正文写入此次读取的诊断或日志。

保存后才读取目录。切换供应商不必等待旧请求结束：对旧供应商的实际读取可以完成，但只能更新自己的记录，不能替换新编辑器中的模型、密钥输入或反馈。工作台跳转不擅自改变已有会话的供应商与模型。

验证入口及范围见 [TESTING.md](TESTING.md)。
