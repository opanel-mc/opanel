# 前端写法

路径相对 `frontend/`。写页面时以同目录的业务组件为样本。`components/ui/`、移植的第三方库、预设数据和生成文件各有自己的格式，不用它们推断页面风格。

## TypeScript 与 JSX

- TS/TSX 通常用 2 空格、双引号、语句末尾分号。多行对象类型常每行一个字段，省略行尾分隔符。写 `if(...)`、`for(...)`、`switch(...)` 和 `} catch (e) {`，简单守卫与返回值同行。复杂条件和三元表达式分行，`&&`、`||`、`?`、`:` 放在续行开头。
- 纯类型导入用 `import type`，与值来自同一模块时可用内联 `type`。按 Oxlint 的类型、内置、外部依赖顺序排，跨目录常用 `@/`，同目录用相对路径。文件用 kebab-case，组件用 PascalCase，Hook 用 `useXxx` 配 `use-xxx.ts`。
- 路由页常用 `export default function`，普通组件、Hook 和工具常用具名函数导出。组件参数就地解构并标类型，包装触发器时可用 `PropsWithChildren & { ... }`。复杂的 ref、协议和复用类型单独命名，参考 `MapCanvasHandle`、`MapCanvasProps`。
- 回调属性用 `onXxx`，内部事件处理用 `const handleXxx = ...`。简单回调可直接内联。多行 JSX 的 `>` 或 `/>` 跟在最后一个属性后，闭合标签对齐。下例摘自 `app/panel/tasks/task-item.tsx`，仅保留开关相关部分。

```tsx
export function TaskItem({
  task,
  disabled,
  onToggle
}: {
  task: ScheduledTask
  disabled: boolean
  onToggle: (enabled: boolean) => void
}) {
  return (
    <Switch
      disabled={disabled}
      checked={task.enabled}
      onClick={(e) => e.stopPropagation()}
      onCheckedChange={onToggle}/>
  );
}
```

## 页面、表单与样式

- 在需要的客户端边界声明 `"use client";`，其下的普通子组件无需逐个重复。面板页先看 `app/panel/sub-page.tsx` 和相邻页面。仅本页使用的卡片、Sheet、工具留在页面目录。通用组件放 `components/`，通用 Hook 放 `hooks/`。[`lib` 下的单元测试](https://github.com/opanel-mc/opanel/pull/647#discussion_r4796862901)统一放在 `lib/tests/`。
- 对话框必须独立放在 `xxx-dialog.tsx`。创建和编辑的回填、校验或提交逻辑有差异时，分别写表单，共用独立的业务规则。参考 `app/panel/permissions/` 下的 `create-node-dialog.tsx` 和 `edit-node-dialog.tsx`，两者共用 `permission-utils.ts` 中的 `getExpiry`。仅字段布局相同无需再拆一层组件。
- 确认操作优先复用 `Alert`。标题用简短的问句，具体对象、影响和不可撤销的后果放在描述中。参考 `economy.create-account.alert.title` 和 `economy.create-account.alert.description`。
- **DataTable 的列定义必须在 `columns.tsx` 中直接导出为数组常量**，例如 `export const playerColumns: ColumnDef<Player>[] = [...]`。严禁用函数生成或返回列定义数组，包括为传入回调而编写的 `getPlayerColumns(onView)`。页面直接使用 `columns={playerColumns}`。单元格的渲染逻辑写在 `cell` 中，参考 `app/panel/players/columns.tsx`、`app/panel/logs/columns.tsx`。
- 在 `columns.tsx` 的 `cell` 中使用 Hook 时，保留 `cell: ({ row }) => { ... }` 的箭头函数写法。`DataTable` 通过 `flexRender` 将 `cell` 渲染为 React 组件。在函数顶层无条件调用 Hook，紧挨着调用行的上方加 `// oxlint-disable-next-line react-hooks/rules-of-hooks`，参考[日志操作列](../../../../frontend/app/panel/logs/columns.tsx)中的 `useSWRConfig()`。
- **同类表格先对照已有列。** 例如 [账户列表](../../../../frontend/app/panel/economy/columns.tsx) 保留外层卡片，玩家头像、名称、在线状态和操作列的对齐沿用 [玩家列表](../../../../frontend/app/panel/players/columns.tsx)。只展示本页需要的字段。行操作的对话框入口放在操作列的 `cell`，如 `AdjustBalanceDialog`，无需让卡片额外保存当前行和弹窗状态。
- **列表分页由前端处理。** 一次获取完整列表，在本地筛选后使用 `DataTable` 的 `pagination` 分页。需要在地址栏保留页码时使用 `paginationQueryKey`，参考 `app/panel/players/page.tsx`。不要向后端传递分页参数。
- 表单沿用 `z.object`、`zodResolver`、`useForm<z.infer<typeof formSchema>>` 和 `Controller`。用 `Field`、`FieldLabel`、`FieldError` 关联输入、标签与错误。编辑时打开再重置当前值，提交成功再关闭，失败保留输入。参考 `app/panel/terminal/edit-shortcut-dialog.tsx`。
- **前端日期时间的解析和格式化统一使用 `date-format-parse`。** 固定格式的字符串用 `parse` 并明确写出格式，带时区的 ISO 时间用 `toDate` 保留原始偏移对应的时间点。显示和表单回填用 `format`，完整日期时间沿用 `YYYY-MM-DD HH:mm:ss`，`datetime-local` 用 `YYYY-MM-DDTHH:mm:ss` 并兼顾输入省略秒的情况。按接口约定区分秒和毫秒，不要手动拼接日期或计算时区偏移。
- 优先用已有 UI 组件、Lucide 图标、Tailwind 主题色和 `cn(...)` 组合条件样式。沿用 `variant`、`size`、`asChild` 和图标按钮的可读标签。长列表或 Sheet 留意窄屏和低高度窗口，把滚动留给内容区，参考 `min-h-0`、`overflow-y-auto`、`o-scrollbar` 的用法。
- 普通文案用 `$("tasks.delete.alert.title", name)`，富文本用现有 `Text` 和 `localizeRich`。按 `lang/README.md` 用 kebab-case 分段命名，各语言键顺序、分组空行和占位符保持一致。公共操作复用已有公共键。不同页面独立维护的标题即使中文相同，也按所属页面命名，例如 `dashboard.monitor.memory.title` 和 `monitor.memory.title`。

## 状态与通信

- 单个页面内的简单流程优先就地写，避免只为转发状态和回调新增 Hook。相邻组件直接传 props。多张卡片、表格和嵌套对话框都要读取同一份页面数据时，参考 `EconomyContext`，由页面提供数据，使用处直接读取。当前行或当前动作仍通过 props 传入。
- 页面持有共享数据与操作，子组件收值和回调。用户点击触发的写请求放在事件处理函数里，避免挂载或回填值触发写入。多个操作确实会交错时，按对象 ID 区分，异步完成后用函数式更新只改对应项。对照 `app/panel/tasks/page.tsx` 和 `task-item.tsx`。
- 可从现有数据直接算出的值就地算。多步计算只需复用最终结果时，[省去中间对象的缓存](https://github.com/opanel-mc/opanel/pull/657/commits/f17ce45f092a86311b36f4a3e4c88daf262abf57)。例如 `server-sheet.tsx` 用一个 `useMemo` 计算 `Array.from(objectToMap(properties).entries())`。渲染用的值放 state，DOM、计时器和高频坐标放 ref，长生命周期监听需要最新回调时可用 `useLatestRef`。
- 实时消息沿用 `lib/ws/` 的 `WebSocketClient`、消息类型联合和 [`useWebSocket`](https://github.com/opanel-mc/opanel/pull/673/commits/8b7e3d8cf99e6fcf584ad4cdc0970dd522cc681b)。连接只随单页开关启停时，可[直接在页面 effect 内订阅并清理](https://github.com/opanel-mc/opanel/pull/599/commits/4b96bde9b66f43a9886a111de28889f66d9290b6)，按需更新状态，避免额外的 Hook 和消息缓冲。
- 构建目标看 `lib/global.ts`，需要区分实际运行的服务端（例如 Paper 包运行在 Leaves 上）时看 `VersionContext`。先查 `lib/server-type.ts` 再考虑新开关。
- 浏览器设置沿用 `lib/settings.ts` 的类型、默认值和读写函数。复制默认设置时直接用 [`structuredClone(defaultSettings)`](https://github.com/opanel-mc/opanel/pull/647/commits/512f4773d435fafa88852c271a494fb66f67b9d8)，避免用 JSON 序列化再反序列化。新增嵌套选项时看旧设置如何补值，避免读取时反复写回。

## HTTP 请求与 SWR

### 页面查询

- **面板内的普通 GET 查询统一用 `useSWR`。** [面板布局](../../../../frontend/app/panel/layout.tsx) 通过 [`lib/swr.ts`](../../../../frontend/lib/swr.ts) 配置缓存和默认 fetcher `sendGetRequest`。直接读取 `data`，不要再用 `useEffect` 发起首次查询、把响应复制到 state 或监听 `refresh-data` 刷新 HTTP 数据。玩家列表和背包等 WebSocket 数据沿用原有刷新机制。
- 共享响应类型放在 `lib/types.ts`。`sendGetRequest<R>` 的泛型参数只传业务字段，返回的 `APIResponse<R>` 已带 `code` 和 `error`。按接口约定处理 Base64。需要调整凭据选项或解码响应时，可自定义 fetcher，参考 [OIDC 配置](../../../../frontend/app/panel/oidc/page.tsx) 和 [服务器配置](../../../../frontend/app/panel/dashboard/use-server-properties.ts)。
- 查询失败时让错误传给 SWR，在 `onError` 中调用 `toastError` 并列出对应的状态码文案。不要在 fetcher 中捕获异常后返回空数组等默认值，以免把请求失败当成查询成功。
- 接口路径用作 key。**影响查询结果的参数都要体现在 key 中**，例如 [游戏规则](../../../../frontend/app/panel/gamerules/page.tsx) 按维度区分，[权限组详情](../../../../frontend/app/panel/permissions/page.tsx) 按组名区分。条件不满足时传 `null`，例如 `versionCtx?.economy ? ECONOMY_KEY : null`，不要有条件地调用 Hook。
- 单处查询就地写。多个组件需要引用同一 key 时，在业务工具文件或对应 Hook 中导出常量。多个页面共用查询和错误处理时，再提取 [`useSaves`](../../../../frontend/hooks/use-saves.ts) 这样的 Hook。
- 页面用 `useLoadingDone` 通知加载完成，成功和失败都要结束加载。条件查询还要覆盖已确定无需请求的情况。下例取自[日志列表](../../../../frontend/app/panel/logs/page.tsx)。

```tsx
const { data, error, mutate } = useSWR<APIResponse<LogsResponse>, AxiosError>(LOGS_KEY, {
  onError(e) {
    toastError(e, $("logs.fetch.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [500, $("common.error.500")]
    ]);
  }
});
const logs = data?.logs;

useLoadingDone(!!data || !!error);
```

### 写操作与缓存刷新

- 写操作和按需下载等手动请求沿用 `lib/api.ts` 的封装。**一个请求函数只负责一个请求，禁止在 `useEffect` 内定义请求函数。** 按接口分别定义具名函数，在同一个函数内发起请求、用 `try/catch` 捕获异常并调用 `toastError`。并行请求各自处理错误。工具函数可返回操作是否成功，由组件决定刷新哪些数据。
- **请求体类型放在发起请求的逻辑文件里**，例如 [`AmountRequestBody`](../../../../frontend/app/panel/economy/economy-utils.ts) 由增减余额两个请求共用。
- **写入成功后只更新受影响的资源。** 当前查询直接调用 `useSWR` 返回的 `mutate()`。跨组件刷新用 `const { mutate } = useSWRConfig();` 获取当前面板缓存的 `mutate`，不要从 `swr` 直接导入全局 `mutate`。无需等待刷新结果时直接调用，不加 `void`。按钮写 `onClick={() => mutate()}`，避免把点击事件当成缓存数据。

| 场景 | 写法 | 示例 |
| --- | --- | --- |
| 当前页面重新读取数据 | `mutate()` | [上传存档](../../../../frontend/app/panel/saves/page.tsx) |
| 子组件刷新指定列表 | `mutate(LOGS_KEY)` | [日志操作列](../../../../frontend/app/panel/logs/columns.tsx) |
| 返回列表前清除旧数据 | `mutate(LOGS_KEY, undefined)` | [日志详情页删除日志](../../../../frontend/app/panel/logs/view/page.tsx) |
| 服务端已确认新值，无需立即重查 | `mutate(updater, { revalidate: false })` | [保存启动命令](../../../../frontend/app/panel/settings/launch-command-dialog.tsx) |
| 一次修改影响多份缓存 | 按 key 分别刷新，或用匹配函数限定范围 | [扩展列表与侧边栏](../../../../frontend/app/panel/settings/extensions.tsx)、[首页与玩家页的白名单状态](../../../../frontend/app/panel/players/use-set-whitelist-enabled.ts) |

### 编辑与竞态

- **普通查询不要额外加 `requestId`、自增计数器、`cancelled` 或 `isMounted`。** 用完整的 key 隔离不同查询，由 SWR 处理重复请求和过期的成功响应。同一 key 下，较早的请求在新请求成功后才报错，仍可能触发 `onError`。`data` 和 `error` 可以同时存在，要区分首次加载失败和已有数据时刷新失败。
- 服务端数据和本地草稿分开管理。参考 [Paper 配置](../../../../frontend/app/panel/paper-config/page.tsx)，保存完成后只更新提交时对应的文件，避免覆盖用户随后输入的内容。重新读取失败时，避免用旧缓存覆盖服务端文件。
- 多阶段请求、模式切换或异步回调涉及 SWR 缓存之外的状态时，先核对过期响应的实际影响，确有竞态再考虑请求序号等措施。例如[监控历史](../../../../frontend/app/panel/monitor/monitor-history-context.tsx)切回实时模式后，要忽略尚未完成的历史详情请求。请求序号无法保证服务端写入顺序。
- 使用 SWR 的组件测试优先用 [`renderWithSWR`](../../../../frontend/test/swr-helper.tsx) 隔离缓存，mock 请求函数，保留真实 SWR 行为。验证请求乱序时，参考[权限组切换测试](../../../../frontend/app/panel/permissions/page.test.tsx)让先发出的请求最后完成。

## Worker 与构建脚本

- 地图 Worker 保持独立的 `lib/map/tile-fetch.ts`，避免引入页面依赖。用 `tile-worker-protocol.ts` 的判别联合与 `satisfies WorkerToMain` 对齐消息。拖动中只重绘缓存，结束后[按缺失坐标请求瓦片](https://github.com/opanel-mc/opanel/pull/683/commits/69e7224847c969a26a04cfc63a84f67c5b9baba2)，省去整份索引查询。保留[地图不可用与请求失败的区别](https://github.com/opanel-mc/opanel/pull/683/commits/525b76dd781c15edc79362afd8edd4b661d14d96)，让页面分别提示。
- 按集合实际存放的内容命名。[`loadedTiles`](https://github.com/opanel-mc/opanel/pull/665#discussion_r4841224317) 只记录已加载的键，[`pendingTilesToReload`](https://github.com/opanel-mc/opanel/pull/652/commits/061bf603410154585f8fd8f07513ce170e5ea6de) 记录待重载的坐标。注释留给名字看不出的原因，例如[复用 FPS 定时器上报瓦片数](https://github.com/opanel-mc/opanel/pull/689#discussion_r4907632849)是为了避免每加载一块就发送一条调试消息。
- Wasm 解码与着色改 `wasm-lib/map-renderer/` 的源文件，接口变化时核对 Worker 调用方。
- 构建脚本用 ESM 和 `node:` 内置模块。先看 `scripts/build-config.js` 中已有的目标解析、产物目录和输入校验，修改构建参数时对照根目录 `BUILDING.md`。
