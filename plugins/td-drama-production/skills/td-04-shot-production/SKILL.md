---
name: td-04-shot-production
description: "短剧镜头生产。细化导演台视频提示词、准备多镜方案或估价。仅经确认后试生成、批量拍摄或续跑变更镜头，先配音再生成视频并写回。Shot prompts, cost estimate, generate shots."
metadata:
  thusdesign.version: "4"
---

# td-04 镜头生产

只估价时只读导演台，价格预览不带 productionBatch，不写回、不提交。试拍仅做选定范围。正式生产默认逐镜，用户明确指定才按 `references/shot-prompt.md` §7 合拍。

先按 `id` 对照 inspect 的 `productionPlan` 和原镜头。Studio 和宿主按同一镜序核对当前短剧、素材和回执。`provisional` 只供暂估，`verify` 按原因核对，`blocked` 先补缺项，`reuse` 跳过。只为当前可执行的第一步报价并请求授权。写回后重新读取，处理下一步。变更和归属的处理见 `references/production-loop.md` 第 1 节。

## 输入 / 输出

- 读：画布导演台（CLI）、`drama/<slug>/assets.md`（素材 id → 素材库 `itemId`）、`worldbuilding.md`（风格锚）。导演台为空 → 先走 td-03。
- 写：导演台镜头（`upsertShot` 细化字段、`setShotProduction` 写目标模型和生成结果）。不在 `drama/<slug>/` 另存生产记录。
- 只使用会话绑定的画布。目标不明确时先问用户。

## 必须遵守

1. **先估价再授权**：用 OMP `ask` 澄清范围或选择模型。所有短剧付费批次在估价与提交顶层带同一 `productionBatch`，原生确认覆盖已报价的准确参数。确认只对当前轮有效。中断、取消、换轮、超时或拒绝后立即停下。核实回执，再为尚未提交的部分重新报价，不省略批次字段。
2. **不重复生成**：只生产约定范围与 `inspect --changed` 的交集。已是最新就跳过。用户明确指定重拍时从全量镜序单列这些镜头，保留原片，重新报价确认。指定重拍或已核实失败并获准重试时，才设 `desk.reshoot` 为 true。失败先查旧 taskId，成功则核实产物、补写回。不要为重跑随意改 prompt、模型或指纹。
3. **指纹只取自 inspect**：`lastGeneratedFingerprint` 必须是细化完成后第二次 `inspect --changed` 读到的该镜 `production.fingerprint`，不自己算、不沿用旧值。
4. **逐镜绑定**：单镜 `generate_video` 与关键帧 `generate_image` 都带 `placement.shapeId`。配音、关键帧和视频每次报价与提交都带相同的 `productionBatch.desk`，从 inspect 取 consoleId 和本次 shots 的 id、shapeId、fingerprint。若有短剧归属，原样带上 `desk.dramaSlug` 和回执中的 `task.dramaSlug`。未分配的台省略这两个字段。任务先保留受管结果，核实后写回。合拍只生成一次，按 §7 处理。`generate_speech` 不带 placement。现场对白默认用 `source_audio`，画外音分轨。
5. **resultRef 只写真实产物**：取本次 `get_job_status` 视频 artifact 的 `storagePath`（相对存储路径），其次取 `assetId`。两者都缺时留 taskId 待查，不写成功、不复用旧结果、不重新扣费。禁止 URL 和本机路径。
6. **点数不够就停**：估价时总点数 > `balance` → 不发起确认，报缺口；生成中途遇到余额不足 → 立即停止整批，已完成的照常写回。
7. **阻塞镜头不生成**：必要参考缺失、失效或配音缺 `voiceId`，列明原因，不估价、不提交。标明对白的镜头不可跳过配音。
8. **尊重 `shotConfig.notes`**：notes 是给生产和剪辑的指示（例如“剪辑取1s”：保留创作值，实际生成按用户接受的模型档位，报告剪辑点），照做但不把原文塞进 prompt。
9. **失败与未知分开**：确定失败才写 `setShotProduction { status: "failed" }`。遇 `SUBMISSION_UNKNOWN` 保留原请求查证，不重交。其他独立镜头仅在预算足够时继续。

## 命令与工具

在已选版且本机已授权的项目使用原生工具 `director_desk_inspect` 和 `director_desk_apply`。宿主绑定当前项目、聊天和画布。多台并存时明确传入目标 `consoleId`，不确定时先问用户。读取时可传 `sceneId` 和 `changedOnly`。已有内容的导演台，每条操作都要把最近 inspect 的 `result.revision` 原样填入 `ifMatch`。确认范围、目标台、镜头及指纹后才写。冲突或版本缺失时先回读。

工具不可用或权限失效时，提示用户在执行电脑的项目插件页确认授权，保留手动编辑。不要尝试从终端或通用画布工具代为执行。下面列出宿主内部的命令映射，仅用于理解参数。

```text
tdcanvas --project-id <projectId> --chat-id <chatId> director-desk inspect <canvasId> [--console <shape:id>] [--scene <sceneId>] [--changed]
tdcanvas --project-id <projectId> --chat-id <chatId> director-desk apply <canvasId> [--console <shape:id>] '<json>'
tdcanvas --project-id <projectId> --chat-id <chatId> director-desk apply <canvasId> [--console <shape:id>] --file <file>
tdcanvas --project-id <projectId> --chat-id <chatId> director-desk apply <canvasId> [--console <shape:id>] --stdin
```

- 本技能用的操作：`upsertShot`（细化）、`setShotProduction`（`targetModelId` / `lastGeneratedFingerprint` / `resultRef` / `status`）。字段与写入语义以 td-03 的 `td-03-director-desk/references/desk-json.md` 为准（`shotConfig` 给出即整块替换，所以改镜头要拿整镜改完再写回）。
- 原生工具：`asset_library_read`（参考图 URL、音色 `voiceId`）、`select_generation_model`、`estimate_generation`、`generate_speech`、`generate_image`（可选关键帧）、`generate_video`、`get_job_status`。入参形状、异步轮询、结果落位、失败退款全部按 `aigc-generation`，先加载它。
- 遇到 `result_unknown` 先读取核对，按 desk-json.md §6 处理。

## 只细化或只准备参数

先读 `references/shot-prompt.md`，按完整镜序查上下文。写草案不受 `--changed` 限制。用户要求多镜连续试拍时按该文的分组规则处理，单独确认，不能代替逐镜回执。

用户说“只细化提示词 / 只准备参数 / 不生成媒体”时，在细化与交付草案处结束：读导演台/声明、按稳定 id 写回已授权的 prompt/结构，给逐镜 prompt、创作时长、建议 operation、参考角色与待补项。素材无 itemId、音色无 voiceId、模型未选时仍可完成内容草稿；用“待补：素材X/音色/模型能力”说明，绝不编造真实 URL、taskId 或可提交状态。无此授权不继续选模型、报价或发起生成确认。

参数草案可含明确标注的示意占位符，但未解析真实媒体/模型时不能称“可提交”。本阶段交付正文与参数说明只作当前任务工作产物，不新建产品生产记录机制。用户另行要求实际生成时，从找变更和阻塞检查重走；未补齐项才阻塞提交，而非阻止创作。

## 流程

1. **核对范围**：先 inspect 完整镜序，按 `td-02-asset-breakdown/references/library-sync.md` §8 更新本批素材来源。旧镜无 sources 先核实绑定。只读估价只算差异。再查 `--changed`，先处理待核实任务，交接断点、失效素材和未通过的定妆不得投产。
2. **细化到可生成**（逐镜，只改需要改的）：
   - prompt：按 `references/shot-prompt.md` 把镜头改写成视频 prompt（主体 / 动作 / 运镜 / 光线 / 时长，对齐场次 `visualAnchor` 与素材）；运镜措辞需要精修时交给 `td-ref-camera-direction`。
   - 参考：`assetRefs` 的每个 `itemId` 用 `asset_library_read` 取 `mediaUrl`；取不到 → 阻塞。
   - 音频计划：按 `references/audio-first.md` 区分现场对白、独白和原生声音，核对 `durationSec` 是否足够。
   - 写回：内容有变的镜头整镜 `upsertShot`。
3. **按能力分组**：用户未指定时用 `select_generation_model`，按输入角色、数量、时长、画幅筛选。双人戏查身份区分，证据特写优先可控首帧，连续动作查首尾帧，精确口型必须有实测依据。能力不明先试拍。选定后把每镜 `targetModelId` 写回。
4. **取最终指纹**：再 `inspect --changed`，只取原范围内仍可生产的镜头，明确重拍的从完整镜序取值，记录 `production.fingerprint`。提交前若内容、模型、媒体或范围变化，停下核对并重新估价。
5. **估价**：每镜每次提交都 `estimate_generation`（配音、可选关键帧、视频各算一次），已知输入参数与真实提交完全相同；依赖 TTS/关键帧尚未完成的下游仅报暂估，提交前用真实 artifact 参数重新估价（见 production-loop），超出确认预算则停下再确认。
6. **报告并确认**：报可拍数、阻塞项、模型、费用和余额。每批只含参数已齐的请求。依赖下一批的费用单列暂估，不能当作授权。
7. **提交并记录**：按配音、关键帧、视频依次完成，收到每个 taskId，立即以原 consoleId、镜头 id 和 shapeId 写入 `task` 再轮询（见生产循环 §7）。配音和关键帧核实后在 `task.artifactRef` 写入受管相对路径，后续步骤使用同一产物。已有有效回执的步骤直接复用。不在聊天正文暴露内部 ID。
8. **写回**：核实本次产物后才用 `setShotProduction` 写入 task、targetModelId、lastGeneratedFingerprint、resultRef 和 generated 状态。回执不明先回读，不盲目重放。
9. **最终报告**：已生成 / 失败（原因）/ 跳过（已最新）/ 阻塞（缺什么）/ 需处理（如台词超长），实际花费点数，notes 里的剪辑提醒；最后 `inspect --changed` 回读，已生成的镜头不应再出现。

每一步的精确调用和 JSON 在 `references/production-loop.md` —— **第一次跑之前先读它**。

## 中断与续跑

- 续跑先按镜头 `production.task` 和已结束的 `production.receipts` 用 `get_job_status` 核对原任务。pending、未知或缺回执都不能重投。完成未写回仅补写，指纹用任务原值。对照已落位媒体和任务历史，无法唯一归属就停该镜。
- 然后从第 1 步重来：`--changed` 天然只剩没做完的镜头。
- 用户在生成期间改镜、手工换片、移走或删除目标时，不覆盖新版本、不按旧编号重建。列出原任务及可核实产物，交用户决定。无匹配回执时保留待核状态。已核实的过期任务可在 Studio 仅归档旧任务，保留当前镜头。再次拍摄前重新报价。
- 合拍成员齐全时一起审片，按同一任务核实全部切点和 `cut.sourceDurationSec`。按 taskId 对账，合拍只计一次。逐镜列已报价、实际点数、已退、待核对和未执行步骤。退款读任务回执中的 `extensions.refunded`，未知时不能按已退处理。

## 按需读取

| 什么时候 | 读哪个文件 |
|---|---|
| 第一次跑流程；写任何 apply JSON 或工具参数之前 | `references/production-loop.md` |
| 细化 prompt、选 operation、写负向约束时 | `references/shot-prompt.md` |
| 镜头有台词 / 声音引用、决定开不开模型自带声音时 | `references/audio-first.md` |
| 某一镜运镜措辞要精修 | 交给 `td-ref-camera-direction` |
| 要先出关键帧图、图像提示词要打磨 | 交给 `td-ref-prompt-doctor` |
| 音色设计 / 克隆、单独做环境音 / 音效 / 配乐 | 交给 `td-ref-sound-design` |
| 镜头结构要改（拆镜、改时长分配、删镜） | 回 `td-03-director-desk` |

## 语言

跟随用户首条消息的语言；字段名、枚举值、operation 名永远是契约里的英文原值。

## 交接

用户要剪辑时交给 `td-05-post-production`。保留真实结果引用、有效入出点、声音来源和缺镜原因。任务成功只代表有产物，未检查表演、接戏、对白与证据可读性时注明待审。
