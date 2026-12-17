# 音频先行：台词、模型自带声音、环境音与音效

现场对白、口播与对口型镜头先配音，再用 `source_audio` 驱动视频。画外音和内心独白只配声，不让画面人物对口型，交 `td-05-post-production` 放独立音轨。声音制作见 `td-ref-sound-design`。

## 1. 每镜选哪条声音路线

| 镜头情况 | 路线 | `options.generateAudio` |
|---|---|---|
| 现场对白，已核实音色 | 先 `generate_speech` 再按已验证支持的模型使用 `source_audio` | 按该模型能力选择，音频参考不等于能保留原声或精确对口型 |
| 画外音或内心独白（见 notes） | 保留原句、音色和实测时间，按无口型镜头选视频路线 | 不把独白当画内人声 |
| 有台词但没有角色音色 | 先做音色并同步 | 未补齐不提交 |
| 无台词，`shotConfig.enableAudio: true` | **模型自带声音**：环境声、动作声由视频模型一起生成；prompt 末尾写一句声音描述 | `true` |
| 无台词，`enableAudio` 未开 | 无声视频 | `false` |
| 以声音为主的内容（关键音效、配乐、广播剧段落） | 直接生成声音作为独立产物（`generate_audio`），不是本技能的镜头结果 | — |

默认只让模型生成环境声、动作声、群杂或喘息等非对白声。已标明台词的镜头必须先核实配音。若用户要求改用模型原生对白，先回到导演台确认创作方案，保留原文，不能跳过已声明的依赖。

## 2. TTS 先行的调用链

1. `voiceRef`（如 `voice-lin`）→ `assets.md` 该条 `itemId` → `asset_library_read` get → `metadata.agent_custom.voiceId`。
2. 配音：`generate_speech`，`operation: "tts.text_to_speech"`，`input.text` = 本镜台词原句（同角色同音色的多句按顺序以一个换行符连接，整段只报一次价、只生成一次），`options.voiceId`，`options.emotion` 取镜头 `emotion`，语速不合适时用 `options.speed`（0.5–2）。
3. `get_job_status` 轮询到 `COMPLETED`，把音频 artifact 的 `storagePath` 原样登记到 `task.artifactRef`，核实 `task.speechKey`，再取对应的 `url` 和 `duration`。时长缺失或不可信则列需核实，不以文本估算假称已实测。
4. 仅现场对白用 `generate_video` 的 `video.reference_to_video`，`references` = 素材参考图 + `{ "url": <音频 url>, "role": "source_audio" }`。独白另交受管音频路径、镜头 id 与入点，不参与口型驱动。
5. 只有台词音频任务成功才提交视频；配音失败 → 该镜 `status: "failed"`，不交视频。

完整 JSON 在 `references/production-loop.md` §5 / §7。

- 按 `allowedOperations` 与 `referenceInputs` 筛选支持图片和 source_audio 的模型。样片要实听实看，检查嘴形、话者、语速和输出音轨。视频无声但口型准确，保留原配音交后期。已含正确对白不重复叠声。能力不足则换模型、原生对白或改为无需对口型的镜头，改路线先经同意。
- 配音音频保留在受管任务里，核实整段台词与音色后登记为配音回执；镜头的 `resultRef` 只放视频。
- 数字人口型（`avatar.*`）只在产品界面可用，Agent 不能提交；用户想要更准的口型时，告诉他可以在界面里用这段配音对该镜做数字人生成。

## 3. 台词时长

- 细化阶段先估：统一采用 td-01 timing-and-cutting.md：中文约每秒 2.5 字、英文每分钟 150 词；实际演员/TTS 可不同，但只有测得时长后才替换估算；台词前后各留约 0.5 秒表演空间。`durationSec` 装不下 → 细化时就提出（改 `durationSec` 或拆镜交给 `td-03-director-desk`），在估价之前解决。
- 配音完成后核对 artifact `duration`：
  - ≤ `durationSec`：正常生成视频。
  - 超出不到 0.5 秒：用 `options.speed` 略提速重配一次（多花一次配音点数，事先已在报告里说明"可能重配"才做，否则先问）。
  - 明显超出：这一镜停下，列为"需处理：台词 X 秒 > 镜头 Y 秒"，配音结果保留；不擅自改 `durationSec`（改了指纹就变，要重新估价确认）。
- 一镜多人对白：`source_audio` 只放一条音频，多人轮流说话很难对齐。优先建议回 td-03 按说话人拆镜；用户坚持不拆 → 列为"需处理"。
- 一句台词跨两镜（td-03 已按剪辑点拆到两镜）：每镜只配自己那一段。

## 4. 环境音、音效、配乐

- 镜头 `audio.ambienceRef` / `sfxRefs` / `musicRef` 指向 assets.md 声音条目。它们是**独立的声音素材**，由 td-02 / td-ref-sound-design 生成并同步到素材库；本技能不为单个镜头重复生成它们，也不把它们作为 `source_audio` 喂给视频（`source_audio` 专给台词驱动口型与节奏）。
- 音轨换版后先重审。仅后期声音变化时沿用已核实原画面需要用户确认，写回同一实际 resultRef 和当前指纹，保留原分段切点。不得仅更新指纹冒充成功。
- 无台词且 `enableAudio: true` 的镜头，可以在 prompt 声音句里点出环境音条目的描述（例："远处低沉的船笛，木栈桥下的水拍声"），让模型自带声音与之接近。
- 环境音/音效/配乐媒体未就绪时可将独立音轨列“待制作”，但 C2 声明 id 本身不存在必须先修引用；voiceRef 缺音色仍阻塞对白路线。
