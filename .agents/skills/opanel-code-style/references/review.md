# 审查意见取舍

先还原具体操作、输入来源和实际后果，再决定是否修改。问题成立时也可以换一种更小的修法。下文用机器人审查意见、维护者回复和后续改动说明判断依据。

## 解释审查意见

先用服主或玩家能执行的操作说明触发条件、原有行为和改动后的结果，再给出判断。分清已经复现、从代码推断和仍需验证的部分。用户按编号追问时沿用原编号，区分要求修复的条目和只需解释的条目。

例如 [Vault 集成](https://github.com/opanel-mc/opanel/pull/725) 中，经济服务晚注册后，服主可以只重启面板。若只在 `OPanel.setServer()` 查询，`/opanel stop` 和 `/opanel start` 会重建控制器，却仍读到旧的空值。每次 Web 服务启动时查一次即可恢复这条路径。运行中自动切换经济插件是另一项需求，需要单独判断。

## 评估触发难度和发生概率

- **核对触发条件是否苛刻。** 先看单个服主按正常流程操作能否触发，再列出必须同时满足的额外条件，例如多人同时编辑、网络异常或请求按特定顺序返回。
- **说明日常使用中发生的可能性。** 常见操作也可能只有在极少数情况下才会造成错误。测试中通过控制响应顺序稳定复现，不能据此推断发生频率。缺少统计数据时给出定性判断和依据，无法判断时说明还缺什么信息。
- **结合后果和修复代价给出建议。** 触发概率极低、只影响显示且刷新即可恢复时，可以建议暂缓修复，避免为此引入额外状态或请求。即使很少发生，可能覆盖存档或丢失配置的问题也要单独评估损失和恢复难度。

例如，服主启用一个[定时任务](../../../../frontend/app/panel/tasks/page.tsx)后离开页面。要让旧响应覆盖新状态，服务端必须已启用任务，但启用请求的响应要等到服主返回页面、重新加载列表并成功禁用同一任务后才到达。这个顺序在日常使用中很难遇到。此时页面会显示任务已启用，服务端仍保持禁用，刷新即可恢复正确显示。

## 有数据损失或错误状态，沿调用链修复

- **读写一致。** [#646 的解码问题](https://github.com/opanel-mc/opanel/pull/646#discussion_r4794861245)会让非空物品解码成空栈，进而清掉原槽位。维护者在[公共层检查解码结果](https://github.com/opanel-mc/opanel/pull/646/commits/dc0045e866588846c52d4fd484c450273abafd82)，又在[使用 codec 的适配器保留完整数量](https://github.com/opanel-mc/opanel/pull/646/commits/7bb17dc11fd385658c2dd91309debaa677b68d1b)。先明确空输入和解析失败各代表什么，再决定在哪一层处理。
- **让失败真正停下来。** [#687 的任务创建失败](https://github.com/opanel-mc/opanel/pull/687#discussion_r4902869962)仍可能启动任务。维护者改成[先保存候选数据，再更新运行状态](https://github.com/opanel-mc/opanel/pull/687/commits/5acbf305f0fcd6a806e8c1d3f6dc0082b072c1fb)。检查写入失败后刷新页面、继续执行或下一次保存时会看到什么。校验失败要给用户有用的原因，见 [#692 的开关报错](https://github.com/opanel-mc/opanel/pull/692/commits/4853b8965eb6973fff1c17bc5db7414124f5cea0)。
- **区分具体平台。** [#552 的 Leaves 问题](https://github.com/opanel-mc/opanel/pull/552#discussion_r4166402569)指出同一个 Paper 包可能运行在 Leaves 上。[合入版本](https://github.com/opanel-mc/opanel/pull/552)保留了运行时的 `serverType`。能由编译目标决定的功能继续用已有判断，避免为每个功能新增环境变量。

## 先验证前提，控制改动范围

- **库本身处理过的事情不用再做一遍。** [#640 的 NBT 回复](https://github.com/opanel-mc/opanel/pull/640#discussion_r4782616772)核对了项目使用的库版本，又保存并重新加载 `player.dat`，确认旧字段会删除。[#648 的下载回复](https://github.com/opanel-mc/opanel/pull/648#discussion_r4796923629)核对 Javalin 的异步写入时序，并在 Windows 上验证文件内容、完成和断连后的清理次数。遇到类似争议，优先检查实际版本和可观察结果。
- **给边界条件划清范围。** [#651 修复了空目录与维度文件重名](https://github.com/opanel-mc/opanel/pull/651/commits/b74d9ee2fc58238fa209e776f74c7f056216648a)，[没有为这个归档场景追加符号链接特例](https://github.com/opanel-mc/opanel/pull/651#discussion_r4798039775)。[#659](https://github.com/opanel-mc/opanel/pull/659#discussion_r4820891428) 也明确了当时临时目录与目标目录的部署前提。换到删除存档等可能丢数据的操作，要重新判断风险，参考 `BasePaperSave.isLoaded()` 在路径无法核实时阻止删除。
- **把有问题的流程简化。** [#684 的机器人建议](https://github.com/opanel-mc/opanel/pull/684#discussion_r4902153262)要让快捷方式重命名一次完成，维护者[在编辑和迁移时固定名称，只让用户改命令](https://github.com/opanel-mc/opanel/pull/684/commits/d20df746904c92c2b2dcda15c24c657db5ea9492)。适用于重命名本就不在需求里的情况。若用户明确要求这个能力，仍要完整实现。
- **状态复杂度跟着交互走。** [#688](https://github.com/opanel-mc/opanel/pull/688/commits/9ed730ea9f8f0015d211255f090481b359409b6a) 把开关 PATCH 从 effect 挪到操作回调，维护者当时[认为再加等待状态过度设计](https://github.com/opanel-mc/opanel/pull/688#discussion_r4903223197)。后来 [#695 出现跨任务保存问题](https://github.com/opanel-mc/opanel/pull/695#discussion_r4942125991)，他[把操作集中到页面，按任务或草稿区分](https://github.com/opanel-mc/opanel/pull/695/commits/fec84bd9ac2b9c94737d6e3f31dd8c7b5eb9cd7c)。先问清哪个响应能覆盖哪个对象，按真实冲突的范围管理状态。
