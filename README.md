<p align="center">
  <img src="docs/basalt-icon.png" width="96" height="96" alt="Basalt 应用图标：深色玄武岩上的三根石柱与一道绿色边光" />
</p>

<h1 align="center">BASALT · 玄武</h1>

Basalt 是 Windows 上的 AI 编程工作台。打开一个本地代码库，选好模型，就能让 Agent 读代码、改文件、跑测试。对话旁边可以看它正在做哪一步、为什么请求执行命令，以及最后改了哪几行。

**[下载 Windows 桌面版](https://github.com/zakolinxi/basalt-workbench/releases/tag/v0.3.1)** · [Windows 便携包](https://github.com/zakolinxi/basalt-workbench/releases/download/v0.3.1/Basalt-0.3.1-x64-portable.zip) · [从源码运行](#从源码运行) · [English](#english)

![Basalt 工作台示例：左侧是项目与会话，中间是 Agent 对话，右侧同时显示待办进度与子代理报告入口](docs/screenshots/inspector-plan.png)

*图为 0.3.1 桌面版，使用示例任务。右栏可以按状态或计划顺序查看待办，点开子代理即可阅读报告。*

## 安装

桌面端需要 **Windows 10 或 11 x64** 和 **Microsoft Edge WebView2 Runtime**。使用安装包或便携包无需安装开发工具。请按用途选择一个版本。

| 用途 | 下载与启动 |
| --- | --- |
| 安装桌面版 | 运行 [Windows x64 安装程序](https://github.com/zakolinxi/basalt-workbench/releases/download/v0.3.1/Basalt_0.3.1_x64-setup.exe)，按向导完成安装。 |
| 免安装使用 | 下载 [Windows x64 便携包](https://github.com/zakolinxi/basalt-workbench/releases/download/v0.3.1/Basalt-0.3.1-x64-portable.zip)，完整解压并关闭旧版，再运行新目录中的 `Basalt.exe`。[SHA-256 校验值](https://github.com/zakolinxi/basalt-workbench/releases/download/v0.3.1/SHA256SUMS.txt) |
| 从手机查看任务或处理审批 | 电脑保持运行，在「设置 → 手机连接」开启访问。手机连到同一局域网后扫码，可直接用浏览器配对，也可使用 Android 客户端。[配对与排错](docs/REMOTE.md) |

习惯在终端里工作，可以使用独立的 Go 程序。[Basalt TUI](basalt-tui/README.md)

## 跑通第一个任务

1. **接入模型。** 打开「供应商」，从模板创建对话供应商，填写服务地址和 API Key，选择可用的模型并保存。使用本机 Ollama 时，地址通常是 `http://127.0.0.1:11434`，可以免填 Key。用 Agent 操作项目时，请选支持工具调用的模型。[供应商配置](docs/PROVIDERS.md)
2. **打开项目。** 在工作台点「添加项目目录」，选择一个你熟悉的代码库，新建会话。在输入框选择 **Agent** 和刚才配置的模型。
3. **先试一次只读调查。** 把下面这段话发给 Agent。

   > 请找出这个仓库的程序入口，以及开发者通常从哪里运行测试。给出你的结论和对应文件路径。只读取文件，不修改文件，也不执行命令。

   成功时，对话里会出现针对这个仓库的回答。点开读取记录，可以核对它实际看过哪些文件。如果模型只回复文字、没有读取记录，先确认会话模式和模型的工具调用能力。

4. **再试一次变更。** 如果项目的 README 缺少启动步骤，可以接着说「根据刚才找到的入口，为 README 补一段本地启动说明」。遇到审批时核对目标路径和操作内容，再决定是否允许。在右栏「变更」中选择文件，即可查看 Diff，并决定保留或撤销这次修改。

## 在工作台里继续做什么

| 如果你想…… | 从这里开始 |
| --- | --- |
| 查看长任务卡在哪一步 | 在右栏打开「任务」。待办保留原计划序号，子代理行显示委派目标和状态，展开可看报告或错误。[右栏近照](docs/screenshots/inspector-detail.png) |
| 同一网关使用不同模型 | 在供应商配置里声明网关实际支持的协议，再用 `/model` 切换模型。路由预览只计算选择结果，手动检测会向服务发送短请求。[模型与协议路由](docs/MODEL_ROUTING.md) |
| 复用工作流或接入外部工具 | 在扩展中心预览 `SKILL.md` 或插件清单。新安装的组件默认停用，可以先读说明，再启用 Skill 或连接 MCP 服务器。[扩展中心](docs/EXTENSIONS.md) |
| 核对代码和测试结果 | 用右栏的代码视图和 Diff 检查文件改动，也可以打开内置终端自行运行测试。[功能与限制](docs/FEATURES.md) |
| 生成或编辑图片 | 在「图像工作区」选择图像供应商和模型。图像路由独立于当前的对话模型。[图像模型与参数](docs/IMAGES.md) |

## 数据与权限

项目记录、会话和变更快照保存在电脑上，供应商 API Key 由 Windows 凭据管理器保存。使用云端模型时，请求会将对话和任务所需的代码上下文发给所选供应商。MCP 环境变量和请求头随配置以明文保存在本机 SQLite 中。[扩展凭据说明](docs/EXTENSIONS.md)

Agent 的文件工具以所选项目目录为边界。命令按当前审批策略处理，获准执行后使用当前 Windows 用户的权限。审查命令时应同时核对工作目录和参数。[安全边界](docs/SECURITY.md)

## 从源码运行

桌面界面使用 React、TypeScript 和 Vite，Tauri 2 的 Rust 后端负责文件操作、模型请求和 SQLite 存储。在 Windows 上准备 WebView2、Node.js 22.12+（22.x）或 24.x、Rust stable 的 MSVC 工具链，以及 Visual Studio Build Tools 的「使用 C++ 的桌面开发」工作负载。

在仓库根目录运行以下命令。

```powershell
npm ci
npm run tauri dev
```

Tauri 会自动启动 Vite 并打开桌面窗口。修改代码后，按需要选择验证或构建命令。

| 命令 | 用途 |
| --- | --- |
| `npm test` | 运行前端单元测试 |
| `npm run test:inspector-ui` | 通过 Chromium 检查桌面和窄屏下的右栏交互，Windows 默认使用 Edge |
| `cargo test --locked --manifest-path src-tauri/Cargo.toml --lib` | 运行 Rust 库测试 |
| `npm run tauri build` | 构建桌面程序及 Windows NSIS 安装包 |

[架构与模块](docs/ARCHITECTURE.md) · [测试说明](docs/TESTING.md) · [界面设计](docs/DESIGN.md) · [提交问题](https://github.com/zakolinxi/basalt-workbench/issues)

## English

Basalt is a local-first AI coding workbench for Windows. Bring a tool-capable model, open a repository, and ask the agent to trace a change from source to tests. Review its commands and diffs in the same window. The desktop app stores sessions locally and sends model requests to the provider you choose. [Windows desktop release](https://github.com/zakolinxi/basalt-workbench/releases/tag/v0.3.1) · [Terminal edition](basalt-tui/README.md)

## 许可与致谢

代码采用 MIT 许可证，© 2026 林汐音（zakolinxi）。内置 Inter 和 JetBrains Mono 字体遵循 SIL Open Font License 1.1。应用图标由 `gpt-image-2.5-sunburst` 生成。感谢 Linux DO 社区。[代码许可证](LICENSE) · [字体许可证](src/assets/fonts/OFL.txt) · [Linux DO](https://linux.do)
