---
name: td-03-director-desk
description: "短剧导演台。结合 td-02-asset-breakdown 素材拆分场次、节拍和镜头，设计表演、调度、景别运镜，核对台词和时长。局部改镜、拆拍或删镜。单镜运镜精修用 td-ref-camera-direction，生产转 td-04-shot-production。Storyboard, shot list, director desk."
metadata:
  thusdesign.version: "6"
---

# td-03 导演台

把剧本拆成**场次 → 节拍 → 镜头**，写进画布上的导演台（分镜的唯一载体）。每个对象有稳定 id，之后的修改和 td-04 生产都按 id 对准它。本阶段不生成任何图片、视频或声音，也不建独立的分镜卡片。

## 输入 / 输出

- 读：`drama/<slug>/script.md`（多集连同 `epNN.md`）、`worldbuilding.md`、`assets.md`。缺剧本 → 先走 td-01；缺 `assets.md` → 提醒用户 td-02 还没做，可以先建台（镜头只在 prompt 里点名素材），素材同步后再补引用。
- 写：当前画布上的导演台（经 CLI）。不在 `drama/<slug>/` 里另存分镜文件。
- 只使用会话绑定的画布。目标不明确时先问用户。

## 必须遵守

1. **id 永不改名、永不复用**：场次 `s<N>`、节拍 `s<N>-b<M>`、镜头 `s<N>-b<M>-<K>`，子 id 嵌套在父 id 下。首建时场次号 = 剧本场景号（多集全剧连续），节拍号 = Beat 号；之后新增须高于同级所有已用编号（含已删除）；inspect 只展示现存对象，历史不明时不承诺最大号+1安全，先核对当前会话的创建/删除回执，仍不明则让用户确认未使用的新编号。
2. **一个节拍 = 一次戏剧价值转变**（扰动 → 转变）；转变的那一刻必须落在同一个镜头里。
3. **镜头 `durationSec` 保留任何正有限创作秒数（可为 1.5 / 7.25 / 20），一镜只有一个运镜**；不因模型档位改创作时长。
4. **`cameraMove` 只能是 17 个枚举值之一**，`endShotType` 按运镜联动表推出——两者都照 `references/camera-moves.md` 抄，不凭记忆写（写错整批被拒）。
5. **镜头 `assetRefs` 只引用已同步素材**：从 `assets.md` 取该条 `itemId`，`role` 为 `reference`（人物 / 场景 / 道具）或 `style`（风格锚）；只声明未同步的素材在 prompt 里点名，交付时列为"待生成素材"。
6. **台词进 `audio.dialogue`**：每条 `characterId`（人物 face 条目 id）+ `text`（本镜原句），有角色声音条目再加 `voiceRef`。
7. **删除必须显式**：upsert 不会删掉请求里没列出的子节点；删已有生成结果（`production.resultRef` 或 `status` 为 `generated` / `stale`）的对象先问用户。

字段、写入语义、完整示例与局部修改示例在 `references/desk-json.md`——**第一次写 apply JSON 之前先读它**。

## 命令

在已选版且本机已授权的项目使用原生工具 `director_desk_inspect` 和 `director_desk_apply`。宿主绑定当前项目、聊天和画布。多台并存时明确传入目标 `consoleId`，不确定时先问用户。读取时可传 `sceneId` 和 `changedOnly`。已有内容的导演台每次写前先读。将返回的 `revision` 原样填入本次每条操作的 `ifMatch`。冲突时重读，说明变化并重新核对范围。删除场次前列出受影响的节拍数、镜头数、已有成果和未结任务，获得明确同意。

工具不可用或权限失效时，提示用户在执行电脑的项目插件页确认授权，保留手动编辑。不要尝试从终端或通用画布工具代为执行。下面列出宿主内部的命令映射，仅用于理解参数。

```text
tdcanvas --project-id <projectId> --chat-id <chatId> director-desk inspect <canvasId> [--console <shape:id>] [--scene <sceneId>] [--changed]
tdcanvas --project-id <projectId> --chat-id <chatId> director-desk apply <canvasId> [--console <shape:id>] '<json>'
tdcanvas --project-id <projectId> --chat-id <chatId> director-desk apply <canvasId> [--console <shape:id>] --file <file>
tdcanvas --project-id <projectId> --chat-id <chatId> director-desk apply <canvasId> [--console <shape:id>] --stdin
```

- 请求体是 `{"operations":[…]}`，操作有 `upsertScene` / `upsertBeat` / `upsertShot` / `delete`（`setShotProduction` 与 `--changed` 属于 td-04）。
- 只传结构化参数。逐项核对返回结果，失败时不要重放已成功的操作。
- 若会话没有绑定画布，先核对项目和画布。不可使用桌面前台项目代替。
- 结果处理（`waiting_canvas` / `not_focused` / `result_unknown` / `warnings` / 校验错误）见 `references/desk-json.md` §6：`result_unknown` 时**先 inspect 对账，绝不盲目重放**。

## 建台流程

1. **先 scoped inspect**：按上方命令核对本轮目标可达。已有场次 → 这是修改而不是首建，按下方「局部修改」走，不重建。来源未绑定、目标不匹配或不可达时先恢复绑定，保留已有文件；用户未要求时不生成大段备用 apply JSON 或计划文件。
2. **读本集全文、制作约定与已有声明**。按场景头、价值行、Beat 映射场次节拍，查出素材类别、状态、`itemId`（`references/splitting-and-timing.md` §1）。
3. **先讲戏再拆镜**。先读 `references/shot-design.md`，定首拍站位、信息差、证据与反应，逐句分配台词。按 `references/splitting-and-timing.md` §3 找剪辑点、算时长，再写运镜和画面。
4. **给用户看计划**（默认模式）：一张表列每场的节拍数、镜头数、秒数、待生成素材，用户确认后再写。
5. **按场写入**：一次 `apply` 只放一个 `upsertScene`（含它的节拍和镜头）；看 `result.results` 全部 `ok`，再 `inspect --scene s<N>` 抽查。一场失败先修这一场，不往下写。
6. **全量回读**：按 `inspect` 实际顺序核对台词、叙事落点和接戏，再按 `references/splitting-and-timing.md` §4 对账时长。缺失项写明原文位置、镜头 id 和原因，不能签收为完整。

### 两种模式

- **用户干预（默认）**：第 4 步计划确认后写；局部修改先说要动哪些 id 再写。
- **全自动**：用户说「全自动 / 直接做完」时不逐步确认，写完一次性汇报。删除带生成结果的对象仍要确认。

## 局部修改（"改第 3 场""把 s2-b1 拆成两拍""删掉 s1-b1-2"）

1. scoped `inspect --scene s<N>` 取目标所在场的现状（修改前的快照）。卡片标题中的编号或旧计划编号不等于业务 id；按场次、节拍、镜头和内容唯一对账，操作使用 inspect 的实际 id / shapeId。不能唯一匹配就停止写入。
2. 只读取本次修改及连续性核对需要的文档段落，不重新生成未修改的整场或整套文件。只为要变的对象组操作：改镜头 = 拿整镜改完整镜 `upsertShot`，保留当前 `title` / `prompt` / `durationSec` 中未授权修改的字段（`shotConfig` / `audio` 给出即整块替换，须先合并已有值）；拆拍 = 原拍保留前半、新拍取下一个空闲号、挪过去的镜头删旧建新；删除 = `delete`，并更新所在节拍的 `targetDurationSec`。示例见 `references/desk-json.md` §5。
3. 位置用 `after`：`upsertBeat` / `upsertShot` 带 `"after": "<同级 id>"` 就落在该兄弟之后，`"after": null` 放到最前，不写则新对象追加末尾、已有对象原位不动。拆拍时新拍写 `"after": "<原拍 id>"`。
4. apply 后再 `inspect --scene s<N>`，与快照逐 id 对比，只允许目标 id 有变化。
5. 同一请求重复执行结果不变（按 id 幂等）；中途失败就按 id 对账后补差。

## 素材交接

新建时用 `references/desk-json.md` 的 sources 记每镜实际用到的声明 id，包括暂未生成的声明。已同步的角色选本场对应妆造，保留 face 身份，声音用实际 voice 条目。按模型参考上限精简，不能丢关键道具。后续同步按 `td-02-asset-breakdown/references/library-sync.md` §8 只更新变更的引用。

## 交付报告

- 报告只列变更摘要、真实回读结果和已保存产物引用；用户未要求全文时，不在聊天里重新输出已保存的完整文档或 apply JSON。
- 变更摘要：新增 / 更新 / 删除的场次、节拍、镜头 id（回读得到的实际结果，不是计划）。
- 时长：各场秒数、全片秒数、与剧本估算及用户目标的偏差（精确指定秒数时任何偏差都明确报告；估算目标 >10% 要报警并给建议）。
- 按本次范围报场次、节拍、台词、关键揭示的已覆盖数与总数，列待补素材和风险。目标外未核对的内容不计入通过。
- `warnings` 与失败条目原样列出。

## 按需读取

| 什么时候 | 读哪个文件 |
|---|---|
| 写 / 改任何 apply JSON 之前；处理 CLI 结果时 | `references/desk-json.md` |
| 填 `shotType` / `cameraMove` / `endShotType` 时 | `references/camera-moves.md` |
| 把剧本映射成场次节拍、拆镜、分配时长、做时长对账时 | `references/splitting-and-timing.md` |
| 选景别运镜、查连续性、写镜头 prompt、竖屏短剧时 | `references/shot-design.md` |
| 某一镜的运镜措辞要精修时 | 交给 `td-ref-camera-direction`（只改该镜 prompt，再按 id upsert 回来） |

## 语言

跟随用户首条消息的语言：中文项目写中文标题、描述和 prompt；英文项目写英文。字段名与枚举值永远是契约里的英文原值。

## 交接

导演台成型、交付报告给出后，告诉用户：下一阶段 `td-04-shot-production` 会逐镜细化 prompt、参考与目标模型，报价确认后只生成指纹变了的镜头并把结果写回镜头；td-03 可随时再调用来改结构。
