# 导演台 JSON（C3）：字段、写入语义、示例

`director_desk_inspect` 输出、`apply` 输入都是这份契约（正本 `packages/ai/lib/drama/director-desk-document.ts`）。CLI 在发请求前就按契约**严格**校验：未知字段、枚举拼错、id 不嵌套都会让整批被拒，画布不变。

## 1. 结构与字段

```
{ scenes: [ { 场次…, beats: [ { 节拍…, shots: [ { 镜头… } ] } ] } ] }
```

**场次** `id`（`s<N>`）、`title`（必填）、`location`、`timeOfDay`（`day`/`night`/`dawn`/`dusk`）、`description`、`visualAnchor`（本场视觉锚：光线、色调、时代质感一句话）、`assetRefs`（本场用到的 assets.md **id** 字符串数组，声明态条目也可以列）。

**节拍** `id`（`s<N>-b<M>`）、`title`（必填，不要自己加 `#01-01` 编号，导演台会自动加）、`description`、`targetDurationSec`。

**镜头** `id`（`s<N>-b<M>-<K>`）、`title`、`prompt`、`durationSec`（三项必填；契约保留正有限创作时长，生成需另核模型档位）、`description`、`shotConfig`、`assetRefs`、`audio`；`production` 由引擎和 td-04 维护：inspect 每镜都带 `production`（`fingerprint`、`status`），upsert 时带上也会被忽略，本阶段不写。inspect 每镜还带只读的 `shapeId`（该镜媒体块在画布上的 id，td-04 生成时用它把结果放进这一镜），upsert 时带上同样被忽略。

**shotConfig**（只允许这些键）：`shotType`、`startShotType`、`endShotType`、`cameraMove`、`aspectRatio`（`16:9`/`9:16`/`1:1`）、`enableAudio`、`emotion`、`notes`，以及 td-04 才填的 `generationMode`、`negativePrompt`、`cameraControl`。枚举见 `camera-moves.md`。

**镜头 assetRefs** `[{ "itemId": "…", "role": "reference" | "style" }]`：
- `itemId` 取 `assets.md` 该条的 `itemId` 字段（同步后才有）。人物、场景、道具用 `role: "reference"`，风格锚用 `role: "style"`（与生成工具的参考角色一致，td-04 直接沿用）。
- 只有 `status: synced` 且有 `itemId` 的条目能进 `assetRefs`；`declared` 的条目只在 prompt 里点名，并在交付时列为"待生成素材"。`stale` / `deleted` 的不引用，提示用户。
- 一镜只引用本镜真正出镜的素材：人物优先 face 条目，换装戏引用 costume 条目；场景用 grid 或 plan 条目。

**audio**：
- `dialogue: [{ characterId, text, voiceRef? }]`：`characterId` 写该人物在 assets.md 的 face 条目 id（如 `char-lin-face`），`text` 是这一镜里说出的原句，`voiceRef` 写 `voice-<人>` 条目 id（有才写）。一句台词跨镜时按剪辑点拆到对应镜头。
- `ambienceRef` / `sfxRefs` / `musicRef`：assets.md 声音节的 `amb-*` / `sfx-*` / `music-*` id。没有对应条目就不写，别编 id。
- 有台词或声音引用的镜头设 `shotConfig.enableAudio: true`。

**素材版本与任务**：按镜头 id 用 `setShotProduction`。首次建台后收集本镜全部声明，传 `production.sources` 数组。每项 `assetId` 是声明 id，`role` 是 reference、style 或 audio。未生成只写这两项。已核实补 `itemId` 和受管 `mediaPath`，角色音色再补 `voiceId`。来源按固定顺序整组提交，视觉引用自动写入 assetRefs，未托管的手工引用保留。只写对应镜头；换图或换音色会改变指纹，改素材显示名不影响它。任务和分段写回见 `td-04-shot-production/references/production-loop.md`。

## 2. id 规则

- id 是身份，**永不改名、永不复用**。改内容用同 id upsert；删掉的编号不再发给新对象。
- 新对象取同级历史已用最大编号 + 1（含已删除编号，核对当前会话回执）；inspect 没有历史墓碑，无法证明历史时先确认未用编号，不复用空洞。首次建台时场次号 = 剧本场景号、节拍号 = Beat 号、镜头号从 1 连续编。
- 子 id 必须嵌套在父 id 下：`s2-b1-3` 只能挂在 `s2-b1`。所以"把镜头挪到另一拍"= 删旧镜 + 在新拍建新 id 的镜头（旧镜已生成的结果随之删除，先问用户）。

## 3. apply 语义（引擎行为）

只要导演台已有场次，所有操作都带同一条最新读取回执的 `ifMatch`，值取自 `result.revision`。即使只读一场，版本仍覆盖完整导演台。以下局部修改的版本仅作格式示例，执行时必须替换。首建空台可省略。每次修改后重新读取，出现 `director-desk-conflict` 时先核对手工修改和目标归属，不能盲目换版本重放。

- 整批先校验、再写；校验失败一条都不写。之后逐条执行，每条回 `{ id, op, ok, error? }`，父级不存在只让那一条失败。
- `upsertScene` / `upsertBeat` **只增改，不删**：请求里没列出的已有子节点保持原样。要删必须显式 `delete`（删场次、节拍会级联删其下全部）。
- `upsertShot` 覆盖 `title` / `prompt` / `durationSec`；`description` / `assetRefs` / `audio` 省略则保留、给出则整块替换；`shotConfig` 给出时**整块替换**（没写的键被清掉），省略则保留。所以改镜头前先 `inspect` 拿到整镜，改完整镜写回。
- 位置：`upsertBeat` / `upsertShot` 操作上可带 `after`（与 `sceneId` / `beatId` 同级）：`"after": "<同级 id>"` 放在该兄弟之后，`"after": null` 放到最前；不写 `after` 时新对象追加到同级末尾、已有对象保持原位。`after` 指向不存在的兄弟时这一条失败、不写入。节拍的 `#01-02` 显示编号随顺序自动重排。
- 当前页没有导演台时 `apply` 会新建一个；有多个时显式指定 `consoleId`，不能按顺序猜测。一个导演台最多 20 场，超出先停下与用户商量（例如按集分画布）。

## 4. 示例：两场首建（一次 apply 可以只放一场，见 SKILL.md）

```json
{
  "operations": [
    {
      "op": "upsertScene",
      "scene": {
        "id": "s1",
        "title": "雨夜码头",
        "location": "旧码头",
        "timeOfDay": "night",
        "description": "价值：期待 → 不安。林夏在雨夜等待接头人",
        "visualAnchor": "冷蓝雨夜，钠灯橙色点缀",
        "assetRefs": ["style-main", "char-lin-face", "scene-dock-grid"],
        "beats": [
          {
            "id": "s1-b1",
            "title": "约定的船位仍空着",
            "description": "林夏倚着缆桩，面向右侧泊位。看清空荡的跳板后，从期待转为不安。",
            "targetDurationSec": 8,
            "shots": [
              {
                "id": "s1-b1-1",
                "title": "码头全景",
                "prompt": "雨夜码头，林夏倚着画面左侧的缆桩，望向右侧空泊位。镜头缓慢推近，钠灯照亮空跳板和积水。",
                "durationSec": 4,
                "shotConfig": { "shotType": "wide", "startShotType": "wide", "endShotType": "medium", "cameraMove": "push-in", "aspectRatio": "16:9", "emotion": "焦躁" },
                "assetRefs": [
                  { "itemId": "<style-main 的 itemId>", "role": "style" },
                  { "itemId": "<char-lin-face 的 itemId>", "role": "reference" },
                  { "itemId": "<scene-dock-grid 的 itemId>", "role": "reference" }
                ],
                "audio": { "ambienceRef": "amb-dock" }
              },
              {
                "id": "s1-b1-2",
                "title": "林夏特写",
                "prompt": "雨夜钠灯侧光，林夏倚着缆桩望向画面右侧，雨水顺着发梢滴落，她的眉头收紧。",
                "durationSec": 4,
                "shotConfig": { "shotType": "close-up", "startShotType": "close-up", "endShotType": "close-up", "cameraMove": "static", "aspectRatio": "16:9", "emotion": "不安", "enableAudio": true },
                "assetRefs": [{ "itemId": "<char-lin-face 的 itemId>", "role": "reference" }],
                "audio": { "dialogue": [{ "characterId": "char-lin-face", "text": "他还没来。", "voiceRef": "voice-lin" }], "ambienceRef": "amb-dock" }
              }
            ]
          },
          {
            "id": "s1-b2",
            "title": "接头人现身",
            "targetDurationSec": 5,
            "shots": [
              {
                "id": "s1-b2-1",
                "title": "来人",
                "prompt": "黑衣人从雾中走出，镜头横移跟随他的脚步，积水倒映钠灯",
                "durationSec": 5,
                "shotConfig": { "shotType": "medium-wide", "startShotType": "medium-wide", "endShotType": "medium-wide", "cameraMove": "track-right", "aspectRatio": "16:9", "emotion": "紧张" }
              }
            ]
          }
        ]
      }
    },
    {
      "op": "upsertScene",
      "scene": {
        "id": "s2",
        "title": "仓库搜查",
        "location": "废弃仓库",
        "timeOfDay": "night",
        "beats": [
          {
            "id": "s2-b1",
            "title": "搜查",
            "targetDurationSec": 9,
            "shots": [
              {
                "id": "s2-b1-1",
                "title": "推门",
                "prompt": "铁门被推开，灰尘在门外透进的光束中飞舞",
                "durationSec": 3,
                "shotConfig": { "shotType": "medium", "startShotType": "medium", "endShotType": "medium", "cameraMove": "static", "aspectRatio": "16:9", "enableAudio": true },
                "audio": { "sfxRefs": ["sfx-iron-door"] }
              },
              {
                "id": "s2-b1-2",
                "title": "手电",
                "prompt": "主观视角，林夏手里的手电光扫过货架，阴影晃动",
                "durationSec": 6,
                "shotConfig": { "shotType": "pov", "startShotType": "pov", "endShotType": "pov", "cameraMove": "handheld", "aspectRatio": "16:9", "emotion": "警觉" }
              }
            ]
          }
        ]
      }
    }
  ]
}
```

（`s2-b1-2` 里的手电是只声明未同步的道具：prompt 点名，不进 `assetRefs`，交付时列为待生成。）

## 5. 局部修改示例

**改一镜**（"s2-b1-1 改成撞门"）：`inspect --scene s2` 拿整镜，改完整镜写回：

```json
{
  "operations": [
    {
      "op": "upsertShot", "ifMatch": "3b9d0c52e8a1f4a7",
      "beatId": "s2-b1",
      "shot": {
        "id": "s2-b1-1",
        "title": "撞门",
        "prompt": "铁门被猛地撞开，灰尘在光束中炸开",
        "durationSec": 3,
        "shotConfig": { "shotType": "medium", "startShotType": "medium", "endShotType": "medium", "cameraMove": "static", "aspectRatio": "16:9", "enableAudio": true },
        "audio": { "sfxRefs": ["sfx-iron-door"] }
      }
    }
  ]
}
```

**拆拍**（"把 s2-b1 拆成两拍"）：`s2-b1` 保留前半并更新时长；后半建新拍（下一个空闲号，这里是 `s2-b2`），用 `"after": "s2-b1"` 紧跟在原拍后面；原属后半的镜头删掉、在新拍下用新 id 重建：

```json
{
  "operations": [
    { "op": "delete", "ifMatch": "3b9d0c52e8a1f4a7", "id": "s2-b1-2" },
    { "op": "upsertBeat", "ifMatch": "3b9d0c52e8a1f4a7", "sceneId": "s2", "beat": { "id": "s2-b1", "title": "闯入", "targetDurationSec": 3 } },
    {
      "op": "upsertBeat", "ifMatch": "3b9d0c52e8a1f4a7",
      "sceneId": "s2",
      "after": "s2-b1",
      "beat": {
        "id": "s2-b2",
        "title": "搜查货架",
        "targetDurationSec": 6,
        "shots": [
          {
            "id": "s2-b2-1",
            "title": "手电",
            "prompt": "主观视角，林夏手里的手电光扫过货架，阴影晃动",
            "durationSec": 6,
            "shotConfig": { "shotType": "pov", "startShotType": "pov", "endShotType": "pov", "cameraMove": "handheld", "aspectRatio": "16:9", "emotion": "警觉" }
          }
        ]
      }
    }
  ]
}
```

**删一镜**（"删掉 s1-b1-2"）：同时把所在节拍的 `targetDurationSec` 改成剩余镜头之和：

```json
{
  "operations": [
    { "op": "delete", "ifMatch": "3b9d0c52e8a1f4a7", "id": "s1-b1-2" },
    { "op": "upsertBeat", "ifMatch": "3b9d0c52e8a1f4a7", "sceneId": "s1", "beat": { "id": "s1-b1", "title": "等待", "targetDurationSec": 4 } }
  ]
}
```

删除前 `inspect` 看目标的 `production`：有 `resultRef` 或 `status` 为 `generated` / `stale`（已生成过）就先向用户确认，删掉会连生成结果一起丢。

## 6. CLI 结果怎么处理

| 结果 | 动作 |
|---|---|
| 正常：`result.document`（inspect）/ `result.results`（apply） | 逐条看 `ok`；失败条目读 `error`，修正后只重发失败的那几条 |
| `result.warnings` 非空 | 导演台上有不符合契约的旧数据被忽略，如实转告用户，不要擅自覆盖 |
| `waiting_canvas` / `canvas_not_ready` | 画布没打开，写入没发生：请用户打开目标画布后重试同一请求 |
| `not_focused` / 目标歧义 | 核对 canvasId 与当前会话绑定的画布，不换用别的画布 |
| `result_unknown` / 超时 / 回执丢失 | 可能已写入：先 `inspect` 对账，只补差的部分，不盲目重放 |
| 本地校验错误（exit 1） | 读错误里的字段路径（常见：`cameraMove` 拼错、多了未知键、id 没嵌套），改 JSON 重发 |
