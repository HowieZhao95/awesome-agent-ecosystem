# 把导演台镜头写成视频 prompt

以审定的导演台分镜为准。单镜精修写回 `upsertShot` 后按原文提交，所有视频估价和提交都设 `options.skipPromptEnhancement: true`，避免二次改写。

## 先接戏，再写画面

读目标镜前后的完整分镜，不能用变更列表推断邻接。只翻译已定的表演与镜头，不改剧情、镜长、台词、资产或切点。缺关键依据标待补，冲突回 td-03。

- **继承**：找上一段在同一时空的末镜。核对实体方位、姿态与朝向、手持物与接触、衣着伤情、情绪和主光。闪回返回接闪回前的现实镜，跨场只延续仍成立的状态。
- **首帧**：写这次取景能看见的部分。换机位仍能从动作或物件认出衔接。双人交代谁看谁，过肩写前后景，单人不引入第二张脸。
- **过程与落点**：用可见动作和反应说清本镜给观众什么信息。末帧留下下一镜要接的手势、视线或物件位置。已定稿的动作不足以接上时，指出断点，不补新事件。

把必要状态写进自包含的短句。不要将检查表、内部 ID、“同上镜”或不被模型识别的占位符送入生成。参考图负责外貌，文字强调变化。

## 1. 结构（一镜一段，按需取用）

1. **镜头与构图**：景别、机位角度、主体在画面里的位置（取 `shotConfig.shotType` / `startShotType`，画幅按 `aspectRatio` 调整构图）。
2. **主体与环境**：谁、在哪。人物用剧本里的名字 + 最能识别的外观要点（发型、服装一两项），与参考图一致；不要重新发明外貌。
3. **动作**：这一镜里发生的**一个**变化（td-03 的节拍转变如果落在本镜，必须写出来）。时长短于 5 秒只写一个动作。证据镜先确定关键细节在画面何处、是否需要全景同时显示连接两端或特写对照；不能给所有镜头套同一中近景再塞全部动作。
4. **运镜**：`cameraMove` 翻译成自然语言的路径 + 速度 + 结束画面（`endShotType`）。一镜一个主运镜；措辞按 `td-ref-camera-direction/references/camera-codec.md`，需要精修整段交给 `td-ref-camera-direction`。
5. **光线与色调**：直接复用所在场次的 `visualAnchor`（同一场所有镜头同一句光线描述，只按机位调整光的方向措辞）。
6. **保持约束**：人物面部 / 服装一致、建筑直线稳定、道具不变形等，只写本镜相关的一两条。
7. **声音**（可选）：只在模型自带声音（`generateAudio: true`）时写一句环境声；台词不写进 prompt，见 `references/audio-first.md`。

长度按任务复杂度与用户语言克制表达；中文通常 60–150 字，英文不硬套中文字数。每句控制一个可观察的变量，不堆"电影感、高清、大片"这类空词。

## 2. 选 operation（按镜头手里有什么）

| 条件 | operation | references |
|---|---|---|
| 有台词、要音频驱动 | `video.reference_to_video` | 素材参考图（`reference` / `style`）≥1 + 配音 `source_audio` 1 条 |
| 有素材参考、无台词（默认） | `video.reference_to_video` | 素材参考图 ≥1 |
| 要严格控制首帧构图（`generationMode: "single-frame"`） | `video.image_to_video` | 关键帧 1 条 `first_frame`（先用 `generate_image` 出关键帧） |
| 有明确起止画面（`generationMode: "keyframe-interpolation"`） | `video.first_last_frame_to_video` | `first_frame` + `last_frame` 各一 |
| 没有任何已同步素材（纯空镜、抽象画面） | `video.text_to_video` | 无 |

- 首尾帧不能与 reference、style 或 source_audio 混用。只有现场对白且需驱动口型才要求音频参考路线。独白、画外音按画面需要选模式，声音单独交后期。
- 选定的模式写进 `shotConfig.generationMode`（`multi-reference` / `single-frame` / `keyframe-interpolation`），让界面和下次生产看得到。
- 关键帧（可选）：`generate_image` 的 `image.reference_to_image`，参考图用同一批素材 `mediaUrl`，图像提示词写法交给 `td-ref-prompt-doctor`；关键帧只登记为中间回执，核实 `task.artifactRef`，按首帧、尾帧的顺序用于下一步，不覆盖成片。每个缺失的关键帧分别估价，计入确认报告。
- 参考图顺序：人物 face / costume 在前，场景 grid / plan 其次，风格锚（`role: "style"`）最后。一镜参考图不超过模型上限（select_generation_model 的候选说明里有），超限时与用户确认后更新镜头的来源及引用，重新读取指纹。报价和提交不得擅自替换、略去或增加素材。

## 3. 与参数的对应

| 导演台 | 生成参数 |
|---|---|
| `durationSec` | `options.duration` 按当前模型支持档位选择；先给保留原镜长的裁剪/分段方案并纳入确认，用户接受后才提交；不改 durationSec，不默默取档位 |
| `shotConfig.aspectRatio` | `options.aspectRatio` |
| 已审定的镜头 prompt | `input.prompt` 原文提交，`options.skipPromptEnhancement: true` |
| `shotConfig.enableAudio` | `options.generateAudio`（台词镜头的取值见 audio-first） |
| `shotConfig.negativePrompt` | `options.negativePrompt`（模型不支持时并入 prompt 末尾"避免……"） |
| `production.targetModelId` | 顶层 `model` |
| `shotConfig.emotion` | 融进动作与表情描述，不单独成句 |
| `shotConfig.notes` | 不进 prompt；按其指示处理（剪辑提醒、首帧来源等） |

## 4. 一致性检查（整批写回前过一遍）

- 同一场次相邻镜头：光线方向、色温、人物站位与视线方向一致，运动方向不反转（除非节拍要求）。
- 同一人物沿用已审定的外观，只更新本场有依据的妆造与临时状态。
- prompt 里点名的每个出镜主体，要么在 `assetRefs` 里有参考图，要么是无需一致性的群演 / 环境元素；点名了 `assets.md` 里只声明未同步的主体 → 阻塞。
- prompt 跟随 `cameraMove`。固定镜头不写推近。要改运镜须回 td-03。

## 5. 负向约束

只写与本镜风险相关的 3–6 个短词，逗号分隔：人物镜头常用"面部变形, 多余手指, 多余人物"；带文字的场景"乱码文字"；全片通用"字幕, 水印"。不要用负向词掩盖设计问题（例如运镜冲突要改运镜本身）。

## 6. 示例

草稿：`林夏倚着缆桩望向右侧空泊位，眉头收紧。`（close-up / static / 4s / 有台词）

细化：`雨夜码头，钠灯从侧面照亮林夏。固定特写，她倚着缆桩，视线停在画面右侧，眉头慢慢收紧，低声说话。雨水从发梢滴下，背景的橙色灯光虚化。`

负向：`字幕, 水印, 面部变形, 多余人物`

## 7. 多镜连续试拍与正式合拍（可选）

限同场相邻、参考与光影一致、无精确口型要求的镜头。关键揭示、复杂调度、不同参考或需要独立重拍时分开。核对当前模型确实支持分时指令、总秒数、画幅和参考数。能力不明只交方案。

按创作秒数累加时间段，写一次共享锚，再逐段写取景、动作和接点。例：“雨夜码头，钠灯侧光。0–2 秒俯拍，右手把照片翻到背面。2–5 秒切固定近景，林夏低头看照片，收回笑容。” 先交分段草案，经用户确认后将共享锚和各段分别写入对应镜头，重新读取并按镜序用单个换行符连接。不得临时追加未写回的描述。

先独立试拍。用户明确接受合拍，且样片证明能遵守切点，才可正式使用。一次报价、一次生成，不指定单镜 placement。每个成员记录同一 taskId 与各自指纹。成片逐段检查动作、首尾帧与可用秒数，禁止仅按计划平分。核验通过后按原成员清单一次提交全部镜头，写同一 resultRef 及各自 `production.cut: { inSec, useSec, sourceDurationSec }`，范围不得重叠。任何一镜变化，按共享任务查齐同组，先评估单独替换还是整段重拍，再报价。仅试拍不得给各镜写成功。
