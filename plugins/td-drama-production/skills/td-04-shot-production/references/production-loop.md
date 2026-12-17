# 生产循环：逐步调用与 JSON

示例镜头 `s1-b1-2`（林夏特写，一句台词）。`<canvasId>` 换成真实值；`itemId`、URL、`voiceId`、taskId、`storagePath` 都必须来自真实工具返回，下面的值只演示形状。

## 1. 找变更

先全量读取。下例中导演台归属 `drama/渡口`，实际使用时从 inspect 复制 `dramaSlug`。试拍取明确选区与变更的交集。指定重拍另列原片与获准重拍范围，包含未改动的指定镜头。核对生产中的 `task` 和已结束的 `receipts`，先查原任务。遇到 `SUBMISSION_UNKNOWN` 保留原幂等请求，暂停该批并查证，不换名或改参数重投。

按 `productionPlan` 的原因处理，保留原片、回执和手工修改。

- `verifyAsset` 先恢复当前项目的读取权限或稍后再查。`assetChanged` 或 `voiceChanged` 时同一 ID 也要停下。请用户核对新旧素材和音色，经确认后只更新对应绑定，重新 inspect 取指纹并重新报价。不沿用旧批次，不擅自换图换声。
- `verifyOutput` 先查原 taskId 及产物。配音和关键帧必须有可用的 storagePath。只有素材 ID、查不到或尚未确定结果时先停。已成功但未落位的只补写。
- `previousDramaTask` 先请用户在 Studio 恢复原短剧归属，再核对原任务。原来未归属的台清空归属即可。`previousDramaTake` 可恢复原归属复用原片，或明确选中后在新剧重新报价确认重拍。新剧按本剧缺少的配音和首尾帧依次补齐。不要移用旧剧的回执或改写归属来绕过核对。

已有场次的写操作都带 `ifMatch`。每次写入前，将下面示例值替换为最近一次 inspect 返回的 `result.revision`。它是导演台版本，和镜头指纹用途不同。审批期间有人修改则重新读取并核实，不能把过期操作套上新版本。

调用 `director_desk_inspect`，传入 `changedOnly: true`。以下为宿主参数映射，不直接从终端执行。

```text
tdcanvas --project-id <projectId> --chat-id <chatId> director-desk inspect <canvasId> [--console <shape:id>] [--scene <sceneId>] [--changed]
```

带 `--changed`（限定场次再加 `--scene`）。读 `result.document.scenes[].beats[].shots[]`：每镜的 `shapeId` 是它在画布上的媒体块 id（只读，第 7 步作 `placement`）；`production` 有 `fingerprint`、`status`（`pending` 从未生成 / `stale` 生成过但改了 / `failed` 上次失败），可能还有 `lastGeneratedFingerprint`、`resultRef`、`targetModelId`。同时记下所在场次的 `visualAnchor`（`--changed` 会保留父级场次与节拍）。

## 2. 取参考与音色

- 参考图：对镜头 `assetRefs` 的每个 `itemId` 调 `asset_library_read` `{ "action": "get", "target": "item", "id": "<itemId>" }`，用返回的 `mediaUrl` 作 `{ "url": …, "role": <该 assetRef 的 role> }`。读不到或没有媒体 → 该镜阻塞。
- 音色：台词的 `voiceRef`（如 `voice-lin`）→ 在 `assets.md` 找到它的 `itemId` → `asset_library_read` get → `metadata.agent_custom.voiceId`。没有 → 阻塞（先用 td-ref-sound-design 设计音色并同步）。

## 3. 细化写回（内容有变才写）

拿 inspect 到的整镜改完写回；`production`、`shapeId` 不要带（带了也被忽略）：

```json
{
  "operations": [
    {
      "op": "upsertShot", "ifMatch": "a483b12bb6acda04", "beatId": "s1-b1",
      "shot": {
        "id": "s1-b1-2",
        "title": "林夏特写",
        "prompt": "雨夜码头，钠灯从侧面照亮林夏。固定特写，她倚着缆桩，视线停在画面右侧，眉头慢慢收紧，低声说话。雨水从发梢滴下，背景的橙色灯光虚化。",
        "durationSec": 4,
        "shotConfig": { "shotType": "close-up", "startShotType": "close-up", "endShotType": "close-up", "cameraMove": "static", "aspectRatio": "16:9", "emotion": "不安", "enableAudio": true, "generationMode": "multi-reference", "negativePrompt": "字幕, 水印, 面部变形, 多余人物" },
        "assetRefs": [{ "itemId": "<char-lin-face 的 itemId>", "role": "reference" }],
        "audio": { "dialogue": [{ "characterId": "char-lin-face", "text": "他还没来。", "voiceRef": "voice-lin" }], "ambienceRef": "amb-dock" }
      }
    }
  ]
}
```

## 4. 目标模型（用户选定后，每镜一条）

```json
{ "operations": [
  { "op": "setShotProduction", "ifMatch": "a483b12bb6acda04", "id": "s1-b1-2", "production": { "targetModelId": "<用户选定的视频模型 id>" } },
  { "op": "setShotProduction", "ifMatch": "a483b12bb6acda04", "id": "s2-b1-1", "production": { "targetModelId": "<用户选定的视频模型 id>" } }
] }
```

将核实过的来源写入 `production.sources`。每条使用素材声明的 assetId、role、itemId 和素材库返回的相对路径 mediaPath。音色另带 voiceId。角色图和环境图缺失时停下补齐，不能以临时 URL 代替受管路径。

然后再 `inspect <canvasId> --changed`，把每镜 `production.fingerprint` 记成本批的"生成指纹"。

## 5. 估价（不扣费、不建任务）

同一批使用相同的 `name` 和 `maxPoints`。名称写明集数、内容与数量，点数上限不得超过用户剩余预算。镜头的每一步从本次 inspect 复制 `desk.consoleId` 和 `desk.shots`，每个成员带镜头 id、shapeId 和 production.fingerprint。有归属的台带上 `desk.dramaSlug`，未分配时省略。明确指定重拍或核实失败后获准重试才传 `desk.reshoot` 为 true。配音与关键帧各绑定一镜，合拍视频按镜序列出全部成员。将这些字段放在 `estimate_generation` 顶层的 `productionBatch` 里，与 tool、arguments 并列。提交时把本项原样的 productionBatch 与 arguments 内的字段并列。单纯询价和依赖未齐的暂估省略批次。

镜头视频和关键帧的 `input.prompt` 逐字使用当前镜头的 prompt，合拍按导演台镜序用单个换行符拼接各镜 prompt。应先把经确认的分段描述写回各镜并重新读取。视频使用每镜已选定的 `production.targetModelId`，`options.duration` 不小于这组镜头的总创作时长。配音使用整段台词和已核实的音色。审批时宿主再次对照原导演台，输入或目标变更就停止。

先报齐本批，按原参数和顺序串行提交。批次按当前轮次、会话、项目、画布和工作区隔离，最多有效 15 分钟。中断或撤销后，剩余请求重新报价并确认。相同请求只占一次。结果未明先查原请求，禁止改批次名、上限、参数或去掉目标重交。读取失败、任务运行中或合拍成员齐全待审时保持关联。旧任务没有目标凭据或合拍成员缺失时，保留待核对状态。仅用户本人可在 Studio 核对后选择“解除任务关联”。该操作保留原回执，不取消任务，不退款，也不授权再次生成。若找回原任务，在原台核实目标、指纹和媒体，重新关联同一待处理回执并核对结果。

```json
{ "tool": "generate_speech", "productionBatch": { "name": "第1集·码头对白一条", "maxPoints": 6, "desk": { "consoleId": "shape:desk-example", "dramaSlug": "渡口", "shots": [{ "id": "s1-b1-2", "shapeId": "shape:shot-example", "fingerprint": "3b9d0c52e8a1f4a7" }] } },
  "arguments": { "operation": "tts.text_to_speech", "input": { "text": "他还没来。" }, "options": { "voiceId": "<voice-lin 的 voiceId>", "emotion": "不安" } } }
```

返回 `{ points, model, balance }`。逐镜累加；`model` 与所选不一致要在报告里指出。总点数 > `balance` → 停，不进确认。

## 6. 报告与确认

```
计划 3 镜
s1-b1-2 | 配音 + 参考生视频（音频驱动） | 4s | <模型> | 6 + ≈62 点
s2-b1-1 | 参考生视频 | 3s | <模型> | 48 点 | notes：剪辑取 1s
s2-b1-2 | 阻塞：道具"手电"未同步到素材库（assets.md 无 itemId）
```

## 7. 逐镜生成

首个付费调用触发本批原生确认。每次提交前按同参复价，价格、模型、范围或余额变化先核对。下一批拿到真实音频和参考图后重新估价。过期、拒绝或结果不明不可改走裸调用。

收到回执立即在原 consoleId 上调 `setShotProduction`，操作顶层传本镜 id、shapeId 和最新 ifMatch，production 内写 `task: { taskId, fingerprint, step }`。step 为 speech、keyframe 或 video，缺省 pending。将本批的短剧归属原样写入 `task.dramaSlug`，未分配时省略。配音和关键帧完成时，带原回执、`task.state: "completed"` 及核实的 `task.artifactRef`。只写对应 artifact 的 storagePath。后续请求中的 URL 必须对应同一受管路径。按本镜所需步骤逐项核实，每次写回后重新 inspect，使用最新的 ifMatch。视频完成必须同次写入真实 resultRef 与原 lastGeneratedFingerprint。确定失败写同一 task 及 status failed；状态不明先核实原任务。

1. 调 `generate_speech`，传第 5 步配音的 `arguments` 各字段及同一 `productionBatch`。立即记回执。
2. `get_job_status` `{ "taskIds": ["<配音 taskId>"] }`，间隔几秒到十几秒轮询，直到 `COMPLETED` / `FAILED`。配音完成时原样复制 `jobs[].snapshot.extensions.speechKey` 到 `task.speechKey`，与原回执一起写入。缺失或不一致则停止核对。音频 artifact 的 `url` 用于下一步，`duration` 用于核对时长（超出 `durationSec` 见 `references/audio-first.md` §3）。
3. 调 `generate_video`（与估价保持相同的顶层 `productionBatch`，其余字段取 `arguments`；配音音频 artifact 的 `url` 作 `source_audio`；`placement.shapeId` = 该镜 inspect 的 `shapeId`，此处只绑定目标，先保留受管产物）：

```json
{
  "tool": "generate_video", "productionBatch": { "name": "第1集·码头近景一镜", "maxPoints": 62, "desk": { "consoleId": "shape:desk-example", "dramaSlug": "渡口", "shots": [{ "id": "s1-b1-2", "shapeId": "shape:shot-example", "fingerprint": "3b9d0c52e8a1f4a7" }] } },
  "arguments": {
    "operation": "video.reference_to_video",
    "model": "<用户选定的视频模型 id>",
    "input": {
      "prompt": "雨夜码头，钠灯从侧面照亮林夏。固定特写，她倚着缆桩，视线停在画面右侧，眉头慢慢收紧，低声说话。雨水从发梢滴下，背景的橙色灯光虚化。",
      "references": [
        { "url": "https://asset.thusdesign.ai/design/example/char-lin-face.png", "role": "reference" },
        { "url": "https://asset.thusdesign.ai/design/example/voice-lin-line1.mp3", "role": "source_audio" }
      ]
    },
    "options": { "duration": 4, "aspectRatio": "16:9", "generateAudio": false, "skipPromptEnhancement": true, "negativePrompt": "字幕, 水印, 面部变形, 多余人物" },
    "placement": { "shapeId": "shape:shot-example" }
  }
}
```

4. 轮询视频 taskId。完成后核对 `jobs[].snapshot.status`、`modelResolution.resolved` 与 `artifacts[]`，例如 `{ "type": "video", "storagePath": "design/u_8f2c/video/7c1e0b.mp4", "url": "https://…", "duration": 4 }`。

桌面按 `aigc-generation` 保留任务回执和受管产物。短剧批次的 `placement` 不会自动修改画布。只有确认目标未移动、未删除，指纹及产物仍匹配，才经下一步授权写回。

## 8. 写回

成功时带上与第 4 步一致的 targetModelId 和指纹，取本次视频 artifact 的 storagePath。示例中的任务、路径、节点和指纹必须整组替换。合拍须核实实际片长，审完所有成员后，用同一份 operations 提交所有成员各自的 `cut: {inSec, useSec, sourceDurationSec}`。单镜或合拍只要写切点，都要在 `cut.sourceDurationSec` 原样填写视频 artifact 的 duration。切点按实际预览帧率核对，秒数和取整后的帧范围都不得重叠或越界。不能从整段视频自动推断各镜切点。

```json
{ "operations": [
  { "op": "setShotProduction", "ifMatch": "a483b12bb6acda04", "id": "s1-b1-2", "shapeId": "shape:shot-example",
    "production": { "targetModelId": "<用户选定的视频模型 id>", "task": { "step": "video", "dramaSlug": "渡口", "taskId": "<回执 taskId>", "fingerprint": "3b9d0c52e8a1f4a7" }, "lastGeneratedFingerprint": "3b9d0c52e8a1f4a7", "resultRef": "design/u_8f2c/video/7c1e0b.mp4", "status": "generated" } }
] }
```

已收到 taskId 的任务确定 `FAILED` 时，传原 taskId、步骤、指纹和 `task.state: "failed"`，同时写 `status: "failed"`。未取得有效 taskId 且已确定提交被拒时才用下面的形式。提交状态未知时不写失败。

```json
{ "operations": [{ "op": "setShotProduction", "ifMatch": "a483b12bb6acda04", "id": "s2-b1-1", "production": { "status": "failed" } }] }
```

`storagePath` 为空时用本次视频 artifact 的 `assetId` 作 `resultRef`（只记录、不挂到镜头媒体上）。**缺少结果引用时不写成功**，省略字段会保留旧值。保留 taskId 与当时的指纹，先查原任务，核实后仅补写该镜。回执不明先 inspect，确定未写入才重试。
