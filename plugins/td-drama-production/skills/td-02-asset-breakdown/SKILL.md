---
name: td-02-asset-breakdown
description: "短剧资产拆解与定妆。按剧本跨集复用风格、人物三视图、场景九宫格、道具四视图及声音，维护 assets.md 并与素材库双向同步。Asset breakdown, character sheets, library sync."
metadata:
  thusdesign.version: "4"
---

# td-02 素材拆解

全剧共用 `drama/<slug>/assets.md`。场次可引用声明 id，镜头画面只引用已同步的 `itemId`。

## 输入 / 输出

- 读：`drama/<slug>/script.md`（多集时连同 `epNN.md`）与 `worldbuilding.md`。缺剧本或世界观 → 先让用户走 td-01，不自行编造。
- 写：`drama/<slug>/assets.md`，frontmatter 与其他文件相同，`stage: 2`：

  ```markdown
  ---
  drama: <slug>
  stage: 2
  updatedAt: 2026-10-01T20:00:00+08:00
  version: 1
  ---
  ```

  每次保存刷新 `updatedAt`、有实质改动 `version` +1；没有变化不升级版本。同步精准改对应 YAML/头字段，保留用户块间旁注、顺序与格式，不用会丢 prose 的 serializeAssetsMarkdown 整文件覆盖。

## assets.md 格式（机器解析，必须逐字遵守）

frontmatter 之后按固定顺序分节：`## 风格`、`## 人物`、`## 场景`、`## 道具`、`## 声音`（声音可省略，其余即使为空也保留标题）。每条素材是所在分节下的一个 ```yaml 代码块，**只允许**下列字段（按此顺序写）：

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | ✅ | 稳定 id，小写字母/数字/连字符（`^[a-z0-9][a-z0-9-]*$`）。写入后**永不改名**，下游镜头按它引用 |
| `name` | ✅ | 显示名，用剧本原名（可中文） |
| `category` | ✅ | `style` / `character` / `scene` / `prop` / `sound`，必须与所在分节一致 |
| `spec` | ✅ | 规格，见下表，一条素材只有一个规格 |
| `styleAnchorRef` | 视觉类必填 | 指向一条 `category: style` 的 id；风格锚与声音不填 |
| `refs` | 可选 | 依赖的其他素材 id 列表（都必须存在于本文件） |
| `prompt` | ✅ | 生成提示词 |
| `sourceItemId` | 同步用 | 已生成媒体在个人「AI 生成」集合里的素材库 item id |
| `itemId` | 同步用 | 同步后回填的项目素材库 item id |
| `mediaPath` | 同步用 | 项目素材库 get 返回的 filePath（相对存储路径）；不存 mediaUrl |
| `status` | ✅ | `declared` / `synced` / `stale` / `deleted` |
| `updatedAt` | ✅ | 本条声明最后修改时间（带时区 ISO） |
| `syncedAt` | 同步用 | 最后一次成功同步时间 |

英文项目名称、prompt与报告用英文；英文规范分节为 `## Style`、`## Characters`、`## Scenes`、`## Props`、`## Sounds`，与上述五个中文分节一一对应。生产解析器兼容两套规范标题；不使用其他自由译名。

分节标题只能是上述中文或英文规范值；未知字段、分节错位、重复 id、引用不存在的 id 都会导致下游解析失败。示例：

```yaml
id: char-lin-face
name: 林砚 · 脸部三视图
category: character
spec: face-three-view
styleAnchorRef: style-main
prompt: 十七岁少年，瘦削，眉骨略高，左眉尾一道浅疤，黑色短发……（正面 / 左侧面 / 右侧面三视图，纯色背景）
status: declared
updatedAt: 2026-10-01T20:00:00+08:00
```

## 类别标准（一条 = 一个规格）

| 类别 | id 形态 | spec | 依赖 |
|---|---|---|---|
| 风格锚 | `style-<模式>` | `key-visual` 单张干净关键视觉 | 无；每个视觉模式一条（通常只有 `style-main`） |
| 人物 | `char-<人>-face` / `-costume` / `-expression` | `face-three-view` 脸部三视图 / `costume-four-view` 妆造四视图 / `expression-grid` 表情九宫格 | costume、expression 的 `refs` 指向同一人的 face |
| 场景 | `scene-<地>-plan` / `-grid` | `floor-plan` 平面图 / `grid-nine` 九宫格 | grid 的 `refs` 指向同一场景的 plan（可加对布局关键的道具） |
| 道具 | `prop-<物>` | `four-view` 四视图 | 无 |
| 声音（可选） | `voice-<人>` / `amb-<地>` / `sfx-<名>` / `music-<名>` | `voice` 角色声音 / `ambience` 场景环境音 / `sfx` 关键音效 / `music` 主题配乐 | voice → 人物 face；ambience → 场景 plan |

写 prompt 与判断"要不要拆这一条"之前，**先读 `references/category-standards.md`**（入选标准、各规格版式、prompt 骨架、世界观与一致性规则）。通用图像 prompt 原理见 `td-01-screenwriter/asset-prompt-rules.md`；需要打磨或诊断单条 prompt 时加载 `td-ref-prompt-doctor`。

## 工作流

1. **先对旧账**：读已有声明、世界观和本批完整剧本，按需回查前集。按首次出现顺序列复用、新增、变体与待确认项。对没有原文依据的猜测不建档。
2. **先定风格锚**：从 worldbuilding 的视觉风格锚与视觉模式写出 `style-*` 条目；之后所有视觉条目的 `styleAnchorRef` 指向它，prompt 不再重复风格描述。
3. **再写依赖根**（face / plan / prop），**后写依赖项**（costume / expression / grid / 声音），`refs` 只指向已写好的 id。
4. 增量写入 `assets.md`（新条目 `status: declared`），汇报复用数、变更项和待生成数。**仅筹备到此为止**，不写素材库。
5. **同步素材库**：先读 `references/library-sync.md`。同一 `itemId` 更换媒体时列出受影响的镜头，不能假定镜头指纹会变化。

### 两种模式

- **用户干预（默认）**：第 1 步名单先给用户确认再写文件；同步前列出将要新增 / 更新 / 标记过期 / 回写的条目，用户确认后执行。
- **全自动**：用户说「全自动 / 直接做完」时，名单与同步不再逐步确认，做完一次性汇报。**生成媒体仍要走确认门**（见下）。

### 用户改动

- 用户改了 `assets.md` → 重新解析文件，按 `references/library-sync.md` 再同步一次。
- 用户说在素材库里改了名称 / 描述 / 媒体 → 同样执行同步，新的一方胜出，并把被覆盖的一方列给用户看。
- 删除素材：把该条 `status` 改为 `deleted` 而不是删掉代码块；同步时只把素材库条目标记为过期，**真正删除素材库条目必须用户明确同意**。

## 生成媒体（可选，默认不做）

无媒体的新条目保留 `declared`，列入待生成，不进素材库。

用户要求出图 / 出声时：

- 先读 `aigc-generation`，用 `select_generation_model` 按图片或声音规格选可用模型。无参考的风格锚用 `generate_image` 的 `image.text_to_image`。每批 `estimate_generation` 和实际生成顶层都带相同 `productionBatch`，按 `td-04-shot-production/references/production-loop.md` §5 执行。下游拿到真实参考后再报价。
- 顺序：风格锚 → face / plan / prop → costume / expression / grid → 声音。依赖项生成时用 `image.reference_to_image`，把风格锚作为 `role: "style"`、把 `refs` 里的素材作为 `role: "reference"`；参考图 URL 取自 `asset_library_read`（`action: "get"`）返回的 `mediaUrl`。
- 声音条目（音色设计、环境音、音效、配乐）按 `td-ref-sound-design` 做。
- 一组生成完成先回读任务与实际产物，再定妆。使用支持图像的当前模型读原图，按相同尺度并排核对脸型、五官、体型和服装，查场景方位、道具尺寸和字符。音色听原始样本。无法看听就交用户确认。主角脸、风格锚、关键造型、场景与音色通过后再生成依赖项。
- 未通过的候选保留在生成历史，不覆盖已审定版本。通过的按 `references/library-sync.md` §5 核实并同步。同步完按 §8 补导演台引用。

## 交接

交给 `td-03-director-desk` 时区分已声明、已核实可用与待补素材。只列变更，说明哪些集受影响。
