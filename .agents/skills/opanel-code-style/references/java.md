# Java 与平台适配

`common/`、`controller/` 等路径相对 `core/src/main/java/net/opanel/`。修改现有类时保留周围的组织方式，只整理本次涉及的代码。通用写法见前三节。涉及业务改动时，再看对应的平台适配、HTTP、存储、调度、WebSocket 或扩展 API 小节。

## 类与成员

### 访问权限和类型

- 新写的普通类、字段、构造器和方法显式写访问修饰符，避免省略修饰符形成包级可见性。内部细节用 `private`，供外部调用的入口用 `public`，专门留给子类的字段、构造器和方法才用 `protected`。`final` 类的成员只选 `public` 或 `private`。接口方法、枚举构造器等按 Java 语法和已有声明写。
- 改已有类时，保留原有的封装边界。例如 `ExtensionTasksAPI` 的构造器仅在包内使用，不要为了补修饰符就扩大可见性。
- 局部变量写出具体类型，不用 `var`。声明可用 `List<Task>`、`Map<String, String>` 等接口类型，实例化用 `new ArrayList<>()`、`new LinkedHashMap<>()`。被调方法明确要求 `HashMap` 时按签名声明。
- 不再重新赋值的成员通常用 `final`。控制器中被 Handler 字段初始化表达式直接引用、在构造器中赋值的依赖，沿用下文 [HTTP 控制器](#http-控制器) 的写法。常量通常写成 `private static final`，采用 `UPPER_SNAKE_CASE`。局部 `final` 参照同一方法的写法，例如固定的路径参数 `final String id = ctx.pathParam("id");`。构造参数和字段同名时写 `this.plugin = plugin;`，无歧义时通常直接用字段名。
- 实现接口或覆盖父类方法写 `@Override`。在已有 `@Rewrite` 约定的适配器里，替换父类已有实现时将 `@Rewrite` 放在 `@Override` 上方。普通接口实现只需 `@Override`。

### 排列顺序

- 导入通常先放项目、平台和第三方类，空一行后放 `java.*`。类内先放常量、紧贴它们的内部类型和成员字段，再放构造器。相同用途的字段相邻，不同组之间空一行。
- **平台实现跟接口排。** 向 `FabricServer` 下放方法时，对照 `OPanelServer`，把 `getCommands()` 和 `getCommandTabList(...)` 放在命令相关方法一组、`getGamerules(...)` 之前。父类已实现的项直接跳过。不要把本次新增的方法一律堆到类尾。
- **业务类按调用流程排。** 例如 [ScheduledTaskManager](../../../../core/src/main/java/net/opanel/task/ScheduledTaskManager.java) 从启动与状态查询到任务查询、创建、更新、单项修改、删除，再到调度、关闭和内部校验。重载相邻，简短入口在前，完整实现在后。私有辅助方法靠近使用处或集中在类尾，遵循同类顺序。
- **控制器按操作排。** 构造器后放公开 Handler，同一资源的查询、创建或更新、删除相邻。私有校验方法和请求体 `record` 通常放在相关 Handler 后面。端点则先定义包类型和监听字段，再写构造器、生命周期回调和具体处理方法。

## 命名与方法拆分

| 要表达的含义 | 常用写法 | 例子 |
| --- | --- | --- |
| 读取或求得一个值 | `getXxx` | `getTask`、`getNextExecutionTime`，即使内部有计算也可用 `get` |
| 更新一个属性 | `setXxx` | `setTaskEnabled`、`setTaskCron` |
| 当前状态或条件 | `isXxx` | `isReady`、`isPending`、`isRunning`，上下文清楚时省掉重复的后缀 |
| 事件或生命周期回调 | `onXxx` | `onConnect`、`onShutdown`、`onPlayerChat` |
| 主动执行操作 | 动词加对象 | `scheduleNextExecution`、`cancelPendingExecution`、`cleanupDownload` |
| 查不到就抛错 | `requireXxx` | `getTask` 可返回 `null`，`requireScheduledTask` 要求运行时对象存在 |

- 相近的布尔方法要能分别回答不同的问题。[`OPanelSave` 的三个状态](https://github.com/opanel-mc/opanel/pull/691#issuecomment-7688339349)中，`isPrimaryWorld()` 判断它是否为当前主世界，`isLoaded()` 判断存档是否包含已加载的世界，`isSelected()` 判断下次启动是否选用它。
- 名字体现值的角色。定时器捕获的 `revision` 与实例当前的 `currentRevision` 比较，执行中的 `snapshot` 与可更新的 `task` 分开。地图的[取样接口叫 `Sampler`](https://github.com/opanel-mc/opanel/pull/693#discussion_r4941324320)，同类型参数用 [`blockSampler` 和 `biomeSampler`](https://github.com/opanel-mc/opanel/pull/693#discussion_r4941329465) 区分用途。
- **同一操作只保留一条核心写入路径。** `setTaskEnabled` 等入口只处理各自的参数与提前返回，剩下的校验、保存、更新运行状态交给 `updateTask`。参数可省略时用重载传入默认值，构造器用 `this(...)` 委托。
- **小判断就地写。** 仅包一层 `if(started)`、转发一次调用或返回一个中间值的私有方法，优先内联。只调用一次但封装了独立步骤、复杂计算或资源生命周期的逻辑仍可单独命名。多个调用方确实共享同一规则时提取，例如 `validateTask`、`sendBodyValidationError`。

## 排版与注释

- 4 空格缩进，左花括号同行。写 `if(...)`、`for(Type item : items)`、`while(...)`、`switch(...)`、`synchronized(lock)`、`try(...)` 和 `} catch (IOException e) {`。
- 简单守卫与返回值同行，如 `if(liveSurface != null) return liveSurface;`。多条语句加花括号。把取参数、校验、执行、返回结果分成小段，段间空一行。一次遍历中需要跳过、替换或累积时优先普通循环，简单映射或校验可沿用 Stream。
- 短表达式能清晰写在一行就保持单行。过长时从最外层左括号后换行，右括号单独对齐，再在内部按层次展开。多行参数各占一行。[长条件逐行展开](https://github.com/opanel-mc/opanel/pull/691#discussion_r4909191900)，续行以 `&&` 或 `||` 开头。[长三元表达式](https://github.com/opanel-mc/opanel/pull/686/commits/c8d0184bc8838fb45c8f0d0911e5c255c517500d)用括号包住，条件、`?`、`:` 分行。

```java
if(
    text.isEmpty()
    || text.contains("\n")
    || text.contains("\r")
    || text.length() > TEXT_LIMIT
) return;

OPanelDifficulty difficulty = (
    reqBody.isHardcore()
    ? OPanelDifficulty.HARD
    : OPanelDifficulty.fromString(reqBody.difficulty())
);
```

链式调用的短校验一行一条。若某个 `.check(...)` 太长，展开这一条的参数，内部 lambda 再分行。参考 [MapController](../../../../core/src/main/java/net/opanel/controller/api/MapController.java)。

```java
reqBody = ctx.bodyValidator(TileListRequestType.class)
        .check(body -> body.tileCoords() != null, "Tile coordinates is missing.")
        .check(
            body -> (
                body.tileCoords() == null
                || body.tileCoords().stream()
                        .allMatch(coord -> coord != null && coord.length >= 2)
            ),
            "Invalid tile coordinates."
        )
        .get();
```

- 在容易误解的判断前写简短英文注释，说明触发条件和原因。例如 `BaseFabricInventory.decodeItemStack` 先解释旧版解码器可能把未知物品解码为空栈，再判断是否应拒绝本次写入。
- 修改已有多阶段流程时，保留仍准确的步骤注释，例如 `SavesController` 上传存档时的复制、解压、校验、移动和清理。步骤发生变化时一起更新注释。

## 接口、公共层与版本实现

### 对照同一功能的实现

从 `common/OPanel*` 接口和调用方找到各平台的实现。先看相邻版本，再按 [platform-modules.json](../../../../platform-modules.json) 查每个平台的基类和各版本的覆盖方法。方法名不同就顺着调用链找，比较相同输入下的执行线程、读写结果和失败处理。改完公共层后，确认哪些版本已经继承改动，哪些还要单独改。

- Fabric 1.21.11 及以下看 `fabric-helper`，26.1 及以上看 `fabric-helper-unmapped`，通用 JSON 配置读写另见 `fabric-config` 的 `JsonConfiguration`。Forge 和 NeoForge 分别核对。Paper 与 Folia 共用 `paper-helper`，要看各自的调度方式。Leaves 使用 Paper 产物，涉及运行时差异时检查 `serverType`。
- 例如 [#710](https://github.com/opanel-mc/opanel/pull/710) 修复 Forge 命令执行问题时，也同步调整了 NeoForge 和 Fabric 的命令执行与存档保存。核对 `sendServerCommand()` 和 `saveAll()` 时，既要看游戏操作在哪个线程执行，也要看调用方何时返回。Paper 和 Folia 通过 `runner.runTask()` 调度，要检查各自的 `TaskRunner` 实现，无需照搬 `server.submit()`。

### 判断哪些代码适合放进 helper

先对照同类的 `Base*` 和版本类，看看哪些逻辑已经共用，哪些仍由各版本直接实现。提取前确认 helper 能用所覆盖版本都支持的 API 表达完整流程，且提取后仍能看清版本差异。不要仅凭代码相似或重复次数决定提取。

| 变化 | 放置方式 |
| --- | --- |
| 平台无关的游戏操作 | 在 `common/OPanel*.java` 定义契约。能用已有能力实现统一行为时考虑 `default`，如 `OPanelInventory.getItem`。跨层传递[位置等有明确语义的值对象](https://github.com/opanel-mc/opanel/pull/599/commits/35bebfea27e86ca8da3fa5d13ca1eb78a5bda8aa)，在输出时再调用 `OPanelPlayerPosition.serialize()`。 |
| 只有部分实现支持的能力 | 先看 `common/features/`，按能力所属对象定义接口。服务器接入 Vault 用 `VaultFeature`，玩家权限等级用 `PlayerPermissionLevelFeature`。让支持的平台直接实现，只有转发逻辑时省去额外的 Manager 或基类。 |
| 同平台多个版本能直接复用的流程 | 优先放进已有的 `BaseFabric*`、`BaseForge*`、`BaseNeo*`、`BasePaper*`。只有子类需要提供的差异点才声明为 `protected abstract`，如 `keyOfCount()`、`keyOfNBT()`。 |
| 游戏 API、映射、标签类型或线程模型不同 | 把差异留在对应平台或版本。如果合并后要引入一串回调、参数开关、反射或版本判断才能还原各自的流程，宁可保留几处直接调用。 |

- **只提取稳定的部分。** [BaseFabricInventory](../../../../fabric/fabric-helper/src/main/java/net/opanel/fabric_helper/BaseFabricInventory.java) 和 [BaseForgeInventory](../../../../forge/forge-helper/src/main/java/net/opanel/forge_helper/BaseForgeInventory.java) 分别实现了“整组物品全部解码成功后再写入”的规则，供各自的版本复用。具体的 `toItemStack()` 留给版本类，例如 Fabric 1.19 用 `ItemStack.fromNbt`，1.21.9 用 `ItemStack.CODEC`。两个平台的流程相似，也无需为此在 `core` 里再包装一套物品类型。
- **允许版本类保留相似的代码。** Fabric 1.21.9 和 1.21.11 共用 `runTask()`，各自的 `sendServerCommand()` 分别调用 `executeWithPrefix` 和 `parseAndExecute`。同样，`fabric-26.1` 的 `FabricServer` 能直接取 dispatcher，只有 `fabric-26.4` 需要自己的 `getCommandRoot()`。

### 背包读写

- **对齐读写语义。** 背包改动要区分在线与离线、整组与单槽、普通槽与装备槽。通用槽位转换复用 `OPanelInventoryType`。旧版 `Count`、`tag` 与新版 `count`、`components` 由版本实现选择。能直接用当前版本的 `getByte` 读取槽位时就地读取，让查询和更新使用相同的缺省值，无需再包一层通用 `readInt`。在线 codec 需要整数数量时传完整的 `int`，旧格式按其原有类型读写。
- **区分空输入和解码失败。** 只有明确的空物品才清槽。批量更新先完成解码，再写入背包。离线单槽更新同一物品时保留未编辑的自定义根字段，换物品时替换旧条目。重复槽位读取和更新都以最后一项为准。参考 `BaseFabricInventory` 和 `BasePaperOfflineInventory`。

## HTTP 控制器

**在构造器中取得共享依赖。** 控制器生命周期内不变的依赖，在 `super(plugin)` 之后从 `plugin` 取一次，赋给私有成员。Handler 字段的 lambda 直接引用这些成员时，沿用 `LuckPermsController` 和 `EconomyController` 的非 `final` 字段声明。刷新时机由持有方决定。例如 `WebServer.start()` 在注册路由前调用 `OPanel.initVault()`，`VersionController` 和 `EconomyController` 共享本次启动的查询结果。

1. 在 `web/WebServer.java` 的对应路径组注册路由，核对 HTTP 方法、参数来源和访问角色。区分 `controller/api/` 的面板接口和 `controller/openapi/` 的对外 HTTP 接口。
2. 控制器继承 `BaseController`，用 `public Handler xxx = ctx -> { ... };`。不同操作分别命名，例如 `updateShortcut` 和 `removeShortcut`。可共用的业务逻辑下放到已有 Manager，不在多个 Handler 里各实现一次。
3. 路径和查询参数用 `ctx.pathParam`、`ctx.queryParam`。原始文本沿用 `ctx.body()`。结构化请求体在类内声明 `private record XxxRequestBodyType(...) {}`，用 `ctx.bodyValidator(...).check(...).get()`。按字段契约解码 Base64，校验非空白可用 `isBlank()`，保留用户输入时避免顺手 `strip()`。
4. **校验与业务各用一段 try。** 参数解析和校验方法返回值或抛异常，避免在里面发送响应后再返回 `null`。参考 `EconomyController.parsePlayerUuid`，由 Handler 读取参数、捕获异常并决定 HTTP 状态。请求体校验失败时在 Handler 内捕获 `ValidationException`，调用 `sendBodyValidationError(ctx, e)` 后立即返回。业务段按异常语义分别处理，不把请求体校验移到全局异常处理器。
5. 创建与编辑的校验完全相同时，参考 [TasksController](../../../../core/src/main/java/net/opanel/controller/api/TasksController.java) 的 `getTaskRequestBody`。更新和删除只共享名称规则时，参考 [TerminalController](../../../../core/src/main/java/net/opanel/controller/api/TerminalController.java)，分别写各自的 validator，只提取 `isValidShortcutName`。删除时无需校验命令内容。
6. **禁止在后端分页。** 列表接口一次返回完整列表，分页由前端处理。Controller 和 Manager 不接收页码或每页条数，也不按页截取数据。

| 返回情形 | 现有封装与用法 |
| --- | --- |
| 更新或删除成功，无额外业务字段 | `sendResponse(ctx, HttpStatus.OK)`。仍返回标准响应，无需把整份列表再传一遍。 |
| 有业务数据 | 将字段放入 `HashMap<String, Object> obj`，交给 `sendResponse(ctx, obj)` 补上 `code` 和 `error`。例如创建任务只额外返回 `taskId`。 |
| 输入无效、目标不存在 | 按契约分别处理 `BAD_REQUEST` 和 `NOT_FOUND`，给出能定位问题的原因。返回错误后结束当前路径。 |
| 持久化失败 | 捕获 `StorageWriteException` 后调用 `sendStorageWriteError(ctx, e)`，由基类记日志并发送统一错误。 |
| 文件或二进制 | 用 `sendContent`。下载流的寿命要覆盖实际发送阶段，参考 `DownloadController.registerPath` 和 `WebServer` 的 `after` 回调 `cleanupDownload`。 |

## 存储和写入失败

- 新存储项先看 `storage/StorageKey`、`Storage` 和 `StorageFile<T>`。沿用注册表、类型和默认值机制。集合可用 `new TypeToken<List<Task>>() {}.getType()` 描述类型。普通默认值就近声明，无需为一种业务数据再建文件包装类。
- **区分首次初始化和读时补全。** JSON 文件不存在时写入默认值。`autoFillMissingValues` 默认开启，已有对象缺少配置字段时补齐。允许用户删除的默认条目要防止读时重新出现，参考 `TERMINAL_SHORTCUTS` 注册时传 `false`。
- **区分调用错误和写入失败。** `Storage.setStoredData` 收到未注册的键时抛 `IllegalArgumentException`。实际写入失败时抛 `exception/StorageWriteException`，保留键和原始异常。调用方据此决定返回 HTTP 错误还是记录后台任务失败。
- **先保存，再改变运行状态。** 用局部副本组织要写入的值，成功后再替换缓存、启动或取消调度。若读取失败，先确认能否安全写回，例如 `ScheduledTaskManager` 会禁止写入以保护原文件。不要默认扩大到备份、重试或额外的临时目录。

## 定时任务与并发

- **按对象分配状态。** `Task` 是可持久化的不可变定义，`ScheduledTask` 持有单个任务的计时、排队和执行状态，`ScheduledTaskManager` 管理集合与执行器。只有明确需要描述状态转换的对象才引入状态机，管理器可沿用 `started`、`shutdown` 等标志。
- **按生命周期安排操作。** 构造阶段加载定义，在 `OPanel.setServer` 中先设置服务端，再启动调度。某个已启用任务的 cron 无效时记录错误日志，保留定义供修正，继续处理其他任务。
- **缩小加锁范围。** `ScheduledTask.run` 在锁内取快照，在锁外执行脚本，最后恢复状态。编辑定义时已经运行的脚本继续使用自己的快照。

## 事件与 WebSocket

- 游戏行为优先从[原生事件](https://github.com/opanel-mc/opanel/pull/611#pullrequestreview-6110207180)获取。聊天由[平台 Listener 采集、Server 发送](https://github.com/opanel-mc/opanel/pull/673/commits/677a158ef193d8b591ce4803278e62427cb2133b)，不依赖前端解析终端日志。玩家移动可按平台采样，共用 `utils/PlayerPositionTracker` 判断变化，再用 `EventManager.get().emit(...)` 发出事件。Paper 可全局轮询，Folia 的 `FoliaListener` 按玩家调度。
- 端点继承 `BaseEndpoint`。在端点内定义 `private static class XxxPacket<D> extends Packet<D>`，包名集中为字符串常量，固定载荷可用私有 `record`。已有端点能承载时直接增加包类型，例如 `PlayersEndpoint` 收到 `fetch-ping` 后，用 `ping` 包返回在线玩家 UUID 到延迟值的映射。
- 在 `onConnect` 内用 `subscribe(ctx.session, ...)` 注册当前会话的处理逻辑。单个请求的结果回复给该会话，所有订阅者都要看到的变化才 `broadcast`。初始快照和增量更新分开，避免为单个功能[另设发布队列和消息编号](https://github.com/opanel-mc/opanel/pull/673/commits/2468d27b0fb3f79a7407d2382a3af94e4fa83d0e)。
- 全局事件监听器保留同一个 `Consumer` 引用，构造时 `on`，`onShutdown` 时 `off`。端点自己创建的定时器也在关闭时停止。参照 `ChatEndpoint` 和 `PlayersEndpoint`，锁内复制共享数据，锁外发送。变更包名、字段或编码时核对 `frontend/lib/ws/` 和对应页面。

## 公开的 Java 扩展 API

- `api/src/main/java/cn/opanel/api/` 放公开接口、值对象、事件和异常。沿用[英文 Javadoc](https://github.com/opanel-mc/opanel/pull/607#issuecomment-7237969555)，说明参数、返回值、异常、线程限制及快照语义。面板内部事件按需开放。
- 实现放 `extension/api/`。以 `TasksAPI` 和 `ExtensionTasksAPI` 为例，先校验参数，再用 `ExtensionContext.call` 或 `run` 调用已有逻辑，返回 `ScheduledTaskInfo` 等不可变快照。公开查询按接口约定返回 `Optional`，不要把内部可变对象或平台类型暴露给扩展。
