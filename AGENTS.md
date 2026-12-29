# OPanel

OPanel 是 Minecraft 服务端管理面板。插件或模组随服务端运行，通过 HTTP 和 WebSocket 提供网页管理功能。Java 端支持 Fabric、Forge、NeoForge、Paper、Leaves 和 Folia，Pumpkin 端使用 Rust 实现，两端共用 `frontend/`。

## 讨论与决策

- 单独问「能不能这样改」「为什么」「看看这条 review」时，先解释现状、触发条件和影响，给出建议，保持代码不动。一次请求里既有修复也有讨论时，按条目区分范围。
- **查看或处理 review 时，逐条评估触发难度和发生概率。** 按[审查意见取舍](.agents/skills/opanel-code-style/references/review.md)说明触发条件是否苛刻、日常使用中有多容易遇到，并结合实际后果和修复代价给出建议。
- **发现前提有误，直接指出并给出依据。** 先核对调用链、实际版本或复现结果。证据不足时说明哪一点还不确定，不要顺着错误前提继续实现，也不要因为用户追问就改口。
- **方案不合适或需要权衡时，在动手前说明。** 用具体场景说明收益、代价和受影响的行为，给出推荐方案和理由。需要用户取舍时，先等用户决定再改相关部分。已经明确的选择和不影响行为的常规实现细节无需反复确认。

## 开始修改前

每次编写或修改本仓库的代码前，必须使用内部技能 [$opanel-code-style](.agents/skills/opanel-code-style/SKILL.md)，按改动范围阅读并遵循其中的写法和审查约定。小改动、重构、脚本和测试也适用。

- Java 端的业务逻辑、平台适配和扩展 API 参见 [Java 与平台适配](.agents/skills/opanel-code-style/references/java.md)。
- 前端参见 [前端写法](.agents/skills/opanel-code-style/references/frontend.md) 和 [Oxlint 配置](frontend/oxlint.config.ts)。
- 审查跨版本适配时，先对照被复制的实现。仅改目录或包名不算新增行为，不要将原有问题误报为本次引入。本次改动或新版 API 实际影响的行为仍需正常审查。

除非另有说明，路径和命令均以仓库根目录为基准。Windows PowerShell 下可用 `npm.cmd` 调用 npm。

## 项目结构

### Java 服务端与扩展

Java 端使用 Gradle 多模块工程。`core` 通过接口调用游戏能力，平台公共模块复用同一平台的实现，版本模块处理具体 Minecraft API 差异。改动时先查同类接口、基类和相邻版本，沿用所在模块的代码风格。

| 位置 | 职责 |
| --- | --- |
| `api/src/main/java/cn/opanel/api/` | 供扩展开发者使用的 Java 接口、事件、值对象和异常 |
| `core/src/main/java/net/opanel/` | 共享业务逻辑、Javalin Web 服务和扩展运行时，入口为 `OPanel.java` |
| `core/src/main/resources/` | 共享后端资源，面板前端由各版本模块构建和打包 |
| `example-extension/` | 示例扩展，包含 Java 入口、`extension.json` 和独立的网页资源 |
| `fabric/` | 版本模块、`fabric-config`、`fabric-helper`（1.21.11 及以下）和 `fabric-helper-unmapped`（26.1 及以上） |
| `forge/`、`neoforge/` | 各自的版本模块及 `forge-helper`、`neoforge-helper` |
| `paper/` | Paper 和 Folia 的版本模块，共用 `paper-helper`。Leaves 使用 Paper 产物 |

`core/src/main/java/net/opanel/` 下常用的入口如下。

- `common/` 定义 `OPanelServer`、`OPanelPlayer` 等接口与领域模型。`common/features/` 定义各平台可选的功能接口。
- `web/WebServer.java` 注册路由和 WebSocket 端点。`controller/api/` 处理面板管理接口，`controller/openapi/` 处理对外开放接口。`endpoint/` 定义 WebSocket 协议，`event/` 对接游戏事件。
- `extension/` 管理扩展加载、生命周期和事件分发。`extension/api/` 实现 `api` 模块公开的 Java 接口。
- `config/` 管理配置，`storage/` 定义存储键和文件读写，`task/` 管理定时任务与命令执行。
- `map/` 负责地图预渲染，`monitor/` 负责监控采样和历史数据，`terminal/` 负责终端和日志监听，`time/` 维护运行时间与 TPS。
- `logger/` 定义日志接口，`annotation/` 和 `exception/` 存放自定义注解和异常。编写通用工具方法前先查 `utils/`。

扩展开发可参考 [opanel-extension-dev](.agents/skills/opanel-extension-dev/SKILL.md)。对比同一平台的两个版本时可使用 [compare-version-modules](.agents/skills/compare-version-modules/SKILL.md)。

### Pumpkin

[根目录 Cargo.toml](Cargo.toml) 定义 Rust 原生插件和工作区。Web 服务使用 Axum 和 Tokio。以下路径相对 `pumpkin/`。

- `lib.rs` 是插件入口，`opanel.rs` 和 `managers.rs` 管理初始化与生命周期。
- `web/` 下的 `server.rs` 启动服务，`controller/` 和 `endpoint/` 分别处理 HTTP 和 WebSocket，`middleware.rs` 和 `auth.rs` 负责请求与鉴权逻辑。
- `player/`、`event/` 和 `scheduled_tasks/` 分别处理玩家、游戏事件和定时任务。`save.rs` 管理游戏存档，`storage.rs` 管理面板数据。
- `assets/` 是独立的资源 crate，负责构建和嵌入面板前端。

### 网页面板

`frontend/` 使用 React、TypeScript、shadcn/ui 和 Tailwind CSS。页面沿用 Next.js App Router 约定，实际通过 [Vite 和 vinext](frontend/vite.config.ts) 开发与静态导出。

| `frontend/` 下的位置 | 职责 |
| --- | --- |
| `app/`、`app/panel/` | 路由、布局、面板页面和页面专用组件 |
| `components/`、`components/ui/`、`contexts/`、`hooks/` | 通用组件、UI 基础组件、React Context 和自定义 Hook |
| `lib/api.ts`、`lib/types.ts`、`lib/ws/` | HTTP 请求、共享类型和 WebSocket 客户端 |
| `lib/emitter.ts` | 共享 EventEmitter。`refresh-data` 触发数据刷新，`loading-done` 通知页面加载完成 |
| `lib/global.ts`、`lib/server-type.ts`、`lib/settings.ts` | 构建版本与目标平台、平台判断、浏览器设置。需要区分实际运行的服务端时查看 `contexts/api-context.ts` 的 `VersionContext` |
| `lang/`、`lib/i18n.ts` | 面板语言包、Minecraft 翻译合并和文案读取 |
| `lib/formatting-codes/`、`lib/ansi-to-html/` | Minecraft 文本格式代码和终端 ANSI 转义序列处理 |
| `lib/monaco/`、`lib/task-command-syntax.ts` | 编辑器主题、日志高亮和定时任务命令语法 |
| `lib/bulletin/`、`lib/update.ts` | 公告读取与校验、版本更新检查 |
| `lib/gamerules/`、`lib/server-config/`、`lib/nbt/`、`lib/snbt/`、`lib/texture.ts` | 游戏规则、`server.properties`、物品数据解析与纹理加载 |
| `lib/map/`、`wasm-lib/` | 地图 Worker、消息协议和瓦片请求。`wasm-lib/` 是独立于 Pumpkin 工作区的 Rust 工程，负责颜色表生成、解码与着色 |
| `assets/`、`public/`、`style/` | 字体、图片、Minecraft 素材、公共静态文件和全局样式 |
| `scripts/`、`vite-plugins/` | 资源准备、构建和按目标选择纹理版本 |
| `test/`、`vitest.config.ts` | 测试初始化、共享辅助工具及 Node 和 jsdom 测试分组 |

## 构建与开发

完整流程见 [BUILDING.md](BUILDING.md)。根目录的 `package.json` 管理 Husky 和 commitlint，前端的依赖和命令在 [frontend/package.json](frontend/package.json)，Node.js 版本范围以其中的 `engines.node` 为准。

- 首次构建前或前端依赖变化后运行 `npm --prefix frontend ci`。Gradle 和 Cargo 都不会自动安装 npm 依赖。本地编译地图 Wasm 还需要 Rust 和 Cargo。
- 本地开发用 `npm --prefix frontend run dev`，前端默认监听 `3001`，开发环境中的 HTTP 和 WebSocket 客户端连接 `localhost:3000`。开发目标默认是 `paper`，环境变量示例见 [frontend/.env.example](frontend/.env.example)。
- [platform-modules.json](platform-modules.json) 登记 Java 版本模块及其依赖的公共模块，供 Gradle 和 CI 使用。目录按平台分组，Gradle 项目名保持扁平，例如 `fabric/fabric-1.21/` 对应 `:fabric-1.21`。新增版本或调整公共模块依赖时同步更新注册表和模块配置。若只改注册表，[CI 变更检测](.github/scripts/detect-builds.mjs) 会报错。
- [settings.gradle](settings.gradle) 根据 `-PbuildTarget=<模块名>` 限定参与配置的版本及其依赖，具体构建任务由 Gradle 任务路径指定。`-PapiOnly=true` 只加载 `api`。
- Java 版本模块在各自的 `gradle.properties` 中声明以 `frontend_env_` 开头的属性。[frontend.gradle](frontend.gradle) 去掉前缀并将变量名转为大写，例如 `frontend_env_vite_opanel_target` 对应 `VITE_OPANEL_TARGET`。前端产物写入该模块的 `build/frontend/`，其中的 `client/` 打包到 JAR 的 `opanel-web/` 下。
- Pumpkin 在 [pumpkin/frontend.properties](pumpkin/frontend.properties) 中直接声明 `VITE_OPANEL_TARGET`、`TEXTURE_VERSIONS` 等变量。[资源构建脚本](pumpkin/assets/build.rs) 将前端输出到 Cargo 的 `<OUT_DIR>/frontend/` 并嵌入插件。编译资源 crate 的 `cargo check` 和 `cargo test` 也可能触发前端构建。
- 两端静态导出都经过 `frontend/dist/`。Gradle 已串行调度各模块的前端构建。避免在同一工作区同时启动多个会构建前端的进程。不要提交生成的 Minecraft 素材、`frontend/wasm-lib/pkg/`、前端构建产物和 `vinext-rsc-compatibility-id`。

## 前端约定

- 编写对话框时必须单独创建 `xxx-dialog.tsx`。使用 `DataTable` 时必须将列定义放在单独的 `columns.tsx` 中。
- 国际化文案按 [frontend/lang/README.md](frontend/lang/README.md) 命名。同一分类内按逻辑顺序排列，分类之间空一行。同步更新各语言文件，保持键、顺序和占位符一致。

### 单元测试

- [Vitest 配置](frontend/vitest.config.ts) 中的 `nodeTests` 指定在 Node 环境运行的测试，其余测试默认使用 jsdom。页面测试通常与页面或组件同目录，`lib`、`components`、`hooks` 的测试分别放在各自的 `tests/` 下。
- 优先复用 `frontend/test/` 下的工具，包括 [test-helper.tsx](frontend/test/test-helper.tsx)、`contexts-helper.ts`、`inventory-helper.ts` 和 `terminal-helper.ts`。
- 包含 React 组件测试时，在文件开头的导入之后声明以下清理逻辑。

```ts
afterEach(() => cleanup());
```

[setup.tsx](frontend/test/setup.tsx) 会 mock `@/lib/i18n`。断言优先使用 `[i18n_id]`，有插值时按 mock 的格式包含参数。只有当组件在 mock 生效前被加载、导致断言失败时，再用正则同时匹配 mock 文案和实际中文文案，参考 [item-dialog.test.tsx](frontend/app/panel/players/inventory/item-dialog.test.tsx)。

## Pumpkin 实现约定

- 优先参照 Java 端的功能、行为和处理流程，允许两端有实现差异。需要向用户确认时，先对照 Java 实现并说明差异。
- 发现 Java 实现存在缺陷、隐患或明显不合理的行为时，暂停相关改动并向用户确认，避免把问题带到 Rust 端。
- 只引入当前功能需要的抽象和保护措施。文件读写默认参照 Java 直接读写，除非用户明确要求或对应 Java 实现已采用原子写入、并发锁等机制。
- 编写工具函数前先查 `pumpkin/utils/`，已有实现直接复用。可能跨业务复用的新函数也放在该目录，只有当前业务专用的函数才留在业务文件中。
- 测试应验证实际行为、边界条件或防止回归。

## 验证与提交

- 全新检出或缺少 Minecraft 翻译文件、Wasm 产物时，安装前端依赖后先运行 `npm --prefix frontend run prelaunch`，再做类型检查或运行依赖这些资源的测试。
- 改完前端代码后运行 `npm --prefix frontend run lint` 和 `npm --prefix frontend run typecheck` 即可，**无需全量构建**。
- 单独运行前端测试时，文件路径相对 `frontend/`，例如 `npm --prefix frontend run test -- app/panel/players/inventory/item-dialog.test.tsx`。
- 改完 Java 代码后**无需执行 Gradle 构建**。
- 编写提交信息时遵循 [commitlint.config.mjs](commitlint.config.mjs)。标题和正文用英文，格式如 `fix(map): report tile loading errors`，可选的 scope 使用小写。
