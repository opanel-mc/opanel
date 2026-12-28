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
- 普通页面请求走 `lib/api.ts` 的 `sendGetRequest<R>` 等封装。共享响应类型放 `lib/types.ts`，泛型参数传业务字段，`APIResponse<R>` 已带 `code` 和 `error`。**请求体类型放在发起请求的逻辑文件里**，例如 `app/panel/economy/economy-utils.ts` 的 `AmountRequestBody` 由增减余额两个请求共用。按现有接口处理 Base64，错误用 `toastError` 和对应状态码文案，加载结束沿用页面的 `loading-done` 或 `useLoadingDone`。
- **一个请求函数只负责一个请求，禁止在 `useEffect` 内定义请求函数。** 在组件内、`useEffect` 外按接口分别定义具名的请求函数，例如 `fetchPlayerList` 和 `fetchGroupList`。由调用方根据当前标签选择要调用的函数，不要在同一个请求函数里按条件切换接口。`useEffect` 负责触发请求、注册和清理监听。
- **调用后端接口时，发起请求、`try/catch` 和 `toastError` 必须写在同一个函数中。** 在 `try` 内直接 `await sendGetRequest(...)`、`await sendPostRequest(...)` 等，在对应的 `catch` 内调用 `toastError` 并列出状态码文案。函数可以返回结果，也可以不返回值。禁止只封装请求，把异常捕获或错误提示留给调用方。并行发起多个请求时，每个请求函数也必须各自处理错误。
- **普通页面请求不要加请求序号或取消标记。** 直接用 `async/await` 和 `try/catch/finally` 处理请求结果，禁止用 `requestId`、自增计数器、`cancelled`、`isMounted` 等标记判断是否更新状态或提示错误。不同列表各自管理数据，`useEffect` 清理时正常移除事件监听、清除定时器或关闭连接。
- 实时消息沿用 `lib/ws/` 的 `WebSocketClient`、消息类型联合和 [`useWebSocket`](https://github.com/opanel-mc/opanel/pull/673/commits/8b7e3d8cf99e6fcf584ad4cdc0970dd522cc681b)。连接只随单页开关启停时，可[直接在页面 effect 内订阅并清理](https://github.com/opanel-mc/opanel/pull/599/commits/4b96bde9b66f43a9886a111de28889f66d9290b6)，按需更新状态，避免额外的 Hook 和消息缓冲。
- 构建目标看 `lib/global.ts`，需要区分实际运行的服务端（例如 Paper 包运行在 Leaves 上）时看 `VersionContext`。先查 `lib/server-type.ts` 再考虑新开关。
- 浏览器设置沿用 `lib/settings.ts` 的类型、默认值和读写函数。复制默认设置时直接用 [`structuredClone(defaultSettings)`](https://github.com/opanel-mc/opanel/pull/647/commits/512f4773d435fafa88852c271a494fb66f67b9d8)，避免用 JSON 序列化再反序列化。新增嵌套选项时看旧设置如何补值，避免读取时反复写回。

## Worker 与构建脚本

- 地图 Worker 保持独立的 `lib/map/tile-fetch.ts`，避免引入页面依赖。用 `tile-worker-protocol.ts` 的判别联合与 `satisfies WorkerToMain` 对齐消息。拖动中只重绘缓存，结束后[按缺失坐标请求瓦片](https://github.com/opanel-mc/opanel/pull/683/commits/69e7224847c969a26a04cfc63a84f67c5b9baba2)，省去整份索引查询。保留[地图不可用与请求失败的区别](https://github.com/opanel-mc/opanel/pull/683/commits/525b76dd781c15edc79362afd8edd4b661d14d96)，让页面分别提示。
- 按集合实际存放的内容命名。[`loadedTiles`](https://github.com/opanel-mc/opanel/pull/665#discussion_r4841224317) 只记录已加载的键，[`pendingTilesToReload`](https://github.com/opanel-mc/opanel/pull/652/commits/061bf603410154585f8fd8f07513ce170e5ea6de) 记录待重载的坐标。注释留给名字看不出的原因，例如[复用 FPS 定时器上报瓦片数](https://github.com/opanel-mc/opanel/pull/689#discussion_r4907632849)是为了避免每加载一块就发送一条调试消息。
- Wasm 解码与着色改 `wasm-lib/map-renderer/` 的源文件，接口变化时核对 Worker 调用方。
- 构建脚本用 ESM 和 `node:` 内置模块。先看 `scripts/build-config.js` 中已有的目标解析、产物目录和输入校验，修改构建参数时对照根目录 `BUILDING.md`。
