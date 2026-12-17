---
name: td-ref-sound-design
description: 声音设计辅助技能：教桌面 Agent 用 thusDesign 的声音模型做角色音色设计 / 克隆（tts.voice_design / tts.voice_clone）、台词配音（tts.text_to_speech）、环境音与音效（audio.text_to_sound）、配乐（audio.text_to_music / audio.music_to_music），以及"先生成台词音频、再用音频驱动视频"的顺序。用户说 设计声音 / 角色音色 / 克隆声音 / 配音 / 台词语音 / 环境音 / 音效 / 配乐 / 背景音乐 / 口型对上台词 时触发。
metadata:
  thusdesign.version: "3"
---

# 声音设计

工具机制（模型推荐与用户确认门、异步 taskId、`get_job_status` 轮询、结果落位、失败退款）**全部按 `aigc-generation`**，本技能只讲"用哪个 operation、怎么写输入"。先加载 `aigc-generation`。

**计费**：生成前用 `estimate_generation` 核对实际参数，报模型、次数、总点数和余额，确认后再提交。短剧估价和提交均带相同的顶层 `productionBatch`，按 `td-04-shot-production/references/production-loop.md` §5 执行。已含在本批确认范围且参数不变的不重复问。试音选定稿里的短句，有现成音色先复用。

## operation 速查

| 工具 | operation | input | 常用 options |
|---|---|---|---|
| `generate_speech` | `tts.voice_design` | `prompt`（音色描述）+ `name`，`previewText` 可选 | — |
| `generate_speech` | `tts.voice_clone` | `name` + `provider: "minimax"` + `references` 恰好 1 条 `role: "source_audio"`（用户提供的干净人声） | — |
| `generate_speech` | `tts.text_to_speech` | `text`（≤10000 字） | `voiceId` 或 `voiceName`（二选一）、`emotion`、`speed`（0.5–2） |
| `generate_audio` | `audio.text_to_sound` | `prompt`；`references` 可选：1.5 ≤6 条，1.0 ≤3 条 `reference` 音频，或 1 条 `image_reference`（二者互斥） | `duration`、`negativePrompt`、`seed` |
| `generate_audio` | `audio.text_to_music` | `prompt`，`lyrics` 可选，`references` 可选 1 条 `cover` | `style`、`duration`、`negativePrompt` |
| `generate_audio` | `audio.music_to_music` | `references` 含一条音频来源（`source_audio` / `source_song` / `source_voice` / `source_instrumental`，各最多 1 条，可再加 1 条 `cover`）；`prompt` / `lyrics` 可选 | 同上 |

- `generate_audio` 只给 `prompt` 时默认是音效；要音乐必须显式传 `operation: "audio.text_to_music"`。
- 音色设计 / 克隆的结果是**可复用音色**：`get_job_status` 返回 `type: "voice-profile"` 的 artifact，带 `voiceId`。记下来（td 流程里写进该声音素材的素材库 `customMetadata.voiceId`），之后配音一律用 `options.voiceId`。音色设计还会附带一段试听音频。
- 真相源：`packages/aigc/src/contracts/operations.ts`；本表与它不一致时以它为准。

## 角色声音简报（写 voice_design 的 prompt）

一句话能让配音导演听懂的描述，按此顺序：

```
性别与年龄感 · 音色质地（低沉/明亮/沙哑/气声/鼻音）· 音高区间 · 语速与节奏 · 口音或地域 · 情绪底色与说话习惯
例：三十岁左右的男声，低沉略带沙哑，中低音区，语速偏慢、句尾常收住，普通话带轻微北方口音，克制、疲惫，偶尔冷笑。
```

`previewText` 用该角色剧本里一句有代表性的台词。同一剧里不同角色的简报要在音色质地或音高上明确区分。

## 环境音 / 音效 / 配乐的 prompt 写法

- **环境音**（`text_to_sound`）：空间 + 主声源 + 远近层次 + 时段，持续、无突出事件。例：`深夜老码头，远处低沉的船笛，近处木栈桥下的水拍声，偶尔的风声，空旷`；`duration` 给足一场戏的长度。
- **关键音效**（`text_to_sound`）：一个事件 = 一条。声源 + 动作 + 材质 + 距离 + 时长。例：`铜钱落在木桌上弹跳两下后静止，近距离，清脆，约 2 秒`。有参考音频时放 `references`（`role: "reference"`）。
- **配乐**（`text_to_music`）：情绪弧线 + 风格 + 配器 + 速度 + 有无人声。例：`压抑到释放的弦乐主题，慢速转中速，大提琴起、钢琴接，无人声，结尾留长音`；需要演唱时才给 `lyrics`。改编已有音轨用 `music_to_music`。

## 视频配声与后期

显式使用 audio.video_to_sound 给画面配声，使用 audio.video_redub 按完整台词重配对白。audio.separate_stems 拆分混音，audio.translate_video 交付跨语视频、独立音轨和可用字幕。参数以媒体生成 Skill 的共享操作契约为准。

## 声音与视频的顺序（音频先行）

- **有台词、对时间敏感的镜头**（对话、口播、对口型）：先 `tts.text_to_speech` 用角色 `voiceId` 生成台词音频 → 再生成视频，把这段音频作为 `role: "source_audio"` 放进 `video.reference_to_video` 的 `references`（同时至少一条 `reference` / `style` 参考图）。不要先出视频再靠后期混音对齐。
- 数字人口型（`avatar.*`，需要人像或视频 + 1–2 条 `source_audio`）目前只在产品界面可用，Agent 不能提交；需要时请用户在界面里用已生成的台词音频操作。
- **无台词镜头**：可直接生成视频，是否让视频模型自带声音按镜头配置（`generateAudio`）；环境音 / 音效需要单独控制时再按上文单独生成。
- **以声音为主的内容**（音效、配乐、广播剧片段）：直接生成声音作为独立产物即可。
- 独白和画外音不驱动画内人物口型。将独立声轨、实测时长与入点交给 `td-05-post-production` 剪辑混音。
