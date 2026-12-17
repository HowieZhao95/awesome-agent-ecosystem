# 故事素材库（World & Asset Bible）—— 统一素材模型 v4

> 构思时可只记影响故事的设定。准备交接 td-02 时，再为实际出现的素材补齐下列制作信息。示例只展示格式，保留本剧已确认的设定。
> **存放**：`drama/<slug>/worldbuilding.md`，顶部 frontmatter 见 SKILL.md「项目文件夹」。
> **下游**：td-02 读本文件（风格锚 / 人物 / 场景 / 道具 / 声音）生成素材清单 `assets.md`；镜头阶段读 `render_style` / 视觉模式 / `audio`。
>
> **核心原则**
> - **参考图 > 文字**：能用参考图锁定的优先登记 `ref_image`。
> - 人物、场景、道具和参考资料按实际内容登记。视觉风格与世界设定共用同一个全局锚。
> - 人物、场景与实物的主素材和变体写入 `items[]`。风格锚的 `items[]` 按视觉模式组织。
> - **声音不单列**：嗓音在人物、音效在道具、环境声/留白在场景，下游 `audio` 从这三处组装。

---

## 制作约定（开拍时按需填）

画幅与集长 · 表演分寸 · 摄影与光源 · 声音与剪辑节奏。沿用下方风格锚。例：竖屏 9:16，每集 90 秒。冲突时压低声音，反转才推近。窗光从左入，签字声后留一拍静默。

## 一、制作素材的组织方式

```
集合 (Collection)
  └─ 实例 (Instance)            ← 一个主体 = 一个实例
       ├─ 元数据·身份           ← id / kind / name，其他字段按第九节区分
       ├─ 元数据·视觉/生成      ← 人物、场景、实物用 style_ref / view_spec / analysis / items[]
       ├─ 元数据·叙事           ← kind 相关：心理/弧线 · setup-payoff · 世界设定…
       ├─ 元数据·下游约定       ← audio 组装 / ui 处理
       └─ items[]               ← 主素材与变体各带 prompt，已有参考图才填 ref_image
```

### 1.1 五个集合 × kind × 命名

| 集合 | kind | 实例 id 前缀 | ref 文件命名 | 可出图 |
|---|---|---|---|---|
| 世界观（**含视觉风格锚 + 世界设定**） | `visual_bible`（锚） | `vibe`，模式为 `vibe-` | `style_<模式>_v1.png` | ✅ |
| 人物 | `character` | `char-` | `character_<角色>_v1.png` | ✅ |
| 场景 | `scene` | `scene-` | `scene_<地点>_v1.png` | ✅ |
| 道具（**含 UI 文字物料**） | `object` | `obj-` | `prop_<道具>_v1.png` / `ui_<内容>_v1.png` | ✅ / 截图合成 |
| 参考资料 | `reference` | `ref-` | （外部影片，无需出图） | ❌ |

> 「世界观」集合只含一个锚实例（kind `visual_bible`）：既承载世界设定字段（规则/体系/历史/势力/知识层级），又是全片视觉风格锚——本就全局，只此一处。
> UI 文字不再是独立 kind，而是 `object` 的一种（带 `copy` / `appears_at`、ref 用 `ui_*`，见 §六.2 例外规则）。

### 1.2 变体与引用规则

- **items[]**：唯一变体容器。`label` 空＝主素材；非空＝子素材。**可出图实例每个 item 都要有 `prompt`**（A 版契约：素材自带 prompt）。
- **护栏**：每**可出图**实例 `items` 1–4；全库**可出图**实例 ≤ 24（reference 不计）。
- **风格引用**：人物、场景和实物的 `style_ref` 指向唯一 `visual_bible` 锚里的视觉模式 id，如 `vibe-现在`。
- **唯一真相源**：`render_style` 只在**顶层**写一份，锚与下游一律继承，不再复制实体值。
- **引用解析（消除歧义）**：`style_ref: vibe-现在` → 在锚的 `items[]` 找 `id: vibe-现在` 的条目 → 用它的 `ref_image` 当 style 垫图。**靠 id 查表，不靠文件名字符串推断**。

---

## 二、制作设定（正文中的 YAML，保留四字段文件头）

```yaml
story_title: "雪原奇缘"       # 作为实例库名前缀，沿用已确认的项目名
language: zh                  # 权威输出语言：治理全部 prompt+元数据+图上渲染文字
render_style: >               # 项目级渲染语言，一行，唯一真相源；锚与下游都继承它
  手绘水彩动画质感，柔和粉彩色板，可见纸纹与颜料晕染，柔光无硬阴影，线条松弛、2–3 阶平涂
style_anchor: vibe            # 风格锚【实例】id（最先生成）
```

> `render_style` 替换测试：换个主体这句还成立 → 留（渲染语言）；绑死此地/此情绪/此天气 → 删，挪进单素材 prompt。

---

## 三、集合 1 · 世界观（锚实例：世界设定 + 视觉风格锚）

> 锚承载：**世界设定字段** + **视觉模式 items**（每个模式一条，是下游 style_ref 的目标）。
> **视觉模式是下游风格锚（style_ref）的唯一来源**，逐栏映射，不得自行套通用模板（如默认把"梦境"写成赛博朋克霓虹）。

```yaml
- id: vibe
  kind: visual_bible
  name: 视觉与世界设定锚
  description: 全片视觉语言 + 世界设定
  tags: [水彩, 手绘动画, 粉彩, 柔光, 雪原]
  # render_style 见正文顶层

  # —— 世界设定（折叠进锚；全局，只此一处；现实题材可整段标"无架空规则"）——
  世界观:
    规则: { 与现实不同: ＿, 与现实相同: ＿（重力/生物/货币/国家）, 技术魔法水平: ＿ }
    体系:                   # 有相关设定时，记录影响情节的能力与边界
      能做: ＿
      不能做: ＿           # 关键
      代价: ＿
      谁会谁不会: ＿
    历史: [ { 事件: ＿, 时间: ＿, 后果: ＿ } ]
    势力: [ { 名称: ＿, 目标: ＿, 手段: ＿, 领导者: ＿ } ]
    知识层级: 各角色分别知道/不知道/误以为的信息，一句一角色（如"守林猎人：知道父亲死讯，不知信物含义，误以为城邦已弃守"）
    展示规则: 观众第一次从什么行动、声音或后果中理解这条规则

  # —— items：视觉模式（不同画面处理才分开，id 即 style_ref 目标）——
  items:
    - id: vibe-现在
      label: 现在
      曝光: 正常             # ⚠ 务必写死：欠曝/正常/过曝（下游最易反转的一栏）
      色调: 冷粉彩
      构图: 正
      光源: 无源柔散射
      质感后期: 纸纹 + 颜料晕染
      prompt: >             # 只写本模式相对全局 render_style 的增量，不复述全局风格
        "现在"时间线风格垫图：正常曝光、冷粉彩调、构图正、无源柔散射、纸纹+颜料晕染。
      ref_image: style_现在_v1.png
      语言锚: ""            # 仅当不出该风格图、靠文字锚定时填 3–5 个视觉词（视觉模式专用）
    - id: vibe-闪回
      label: 闪回
      曝光: 过曝
      色调: 暖琥珀褪色
      构图: 略偏
      光源: 顶部漫光
      质感后期: 颗粒 + 边缘晕开
      prompt: >
        "闪回"时间线风格垫图：过曝、暖琥珀褪色、构图略偏、顶部漫光、颗粒+边缘晕开。
      ref_image: style_闪回_v1.png
      语言锚: ""
```

---

## 四、集合 2 · 人物（按实际出场和制作需要登记）

> 主素材 + 体态/着装等子素材，都是 `items[]` 条目（label 非空即子素材）。子素材可不填——没图也没必要就省略。

```yaml
- id: char-shoulin
  kind: character
  name: 守林猎人          # 库名将被前缀为「雪原奇缘 · 守林猎人」
  style_ref: vibe-现在    # 指向锚里某视觉模式 item 的 id
  description: 中年独臂守林猎人，沉默坚毅
  tags: [守林人, 独臂, 兽皮斗篷, 中年, 沉默]
  view_spec: character_sheet     # 全身立绘 + 三视转身 + 头肩特写
  analysis: { 主体: 独臂守林猎人, 风格: 手绘水彩, 色调: 冷褐, 构图: 角色三视, 情绪: 坚毅孤独, 适用场景: 主角全片 }
  audio: { 嗓音: 低沉沙哑短句 }   # 下游 dialogue 从此取
  items:
    - label: ""           # 主素材（必有 prompt）
      prompt: >
        约 50 岁独臂男性守林人，右臂齐肘缺失，粗灰兽皮斗篷、磨损皮护腕，左脸一道旧疤。
        全身立绘（放松中性站姿）+ 三视转身（正/侧/背，同一人）+ 头肩特写。表情中性。
        无表情网格 / 服装面板 / 正文标签。
      ref_image: character_守林猎人_v1.png
    - label: 体态          # 子素材（可选）
      prompt: 背微弓、独臂持弓姿，重心偏左
      ref_image: character_守林猎人_体态_v1.png
    - label: 着装          # 子素材（可选）
      prompt: 全片同一兽皮斗篷，结尾肩头积雪
      ref_image: character_守林猎人_着装_v1.png
```

**叙事·char-shoulin（按需）**

守林人独居多年，习惯扛下所有事。女儿回来后，他仍只把巡山路线画在自己那份地图上。第一次请她带路时，他把铅笔递给了她。

可记下影响表演的关系、习惯、称呼与声音，或人物在关键处为什么改变做法。无对白也可以靠行动区分人物。沿用已有设定，不为填表新增剧情。

---

## 五、集合 3 · 场景（只列剧情重要地点；主素材为无人 scene_ref）

```yaml
- id: scene-valley
  kind: scene
  name: 雪原谷地
  style_ref: vibe-现在
  description: 三面雪脊环抱的避风谷地，全片主舞台
  tags: [雪原, 谷地, 篝火, 避风]
  view_spec: scene_board          # 主 establishing 广角 + 2–4 局部细节
  analysis: { 主体: 雪原谷地, 风格: 手绘水彩, 色调: 冷白, 构图: 广角全景, 情绪: 苍茫, 适用场景: 主要外景 }
  audio: { 环境声: 高频风啸, 留白: 篝火夜的刻意静默 }   # 下游 ambience/silence 从此取
  items:
    - label: ""           # 主素材
      prompt: 三面雪脊环抱的避风谷地，无人全景，正常天光。establishing 广角 + 2–4 局部细节。
      ref_image: scene_雪原谷地_v1.png
    - label: 夜晚篝火       # 子素材：同一谷地几何不变，只变状态增量
      prompt: 同一谷地，几何/布局不变，改夜晚 + 篝火暖光点
      ref_image: scene_雪原谷地_夜_v1.png
```

**叙事·scene-valley**：功能（哪些场景在此发生）＿ / 视觉质感（昼夜雨晴、显著标识物）＿

---

## 六、集合 4 · 道具（实物与屏幕文字，同属 object）

### 6.1 实物道具

```yaml
- id: obj-coin
  kind: object
  name: 铜钱信物
  style_ref: vibe-现在
  description: 边缘有刻痕的旧铜钱，父亲遗物
  tags: [铜钱, 信物, 刻痕, 遗物]
  view_spec: object_board         # 三视正交 + 1–3 细节特写
  analysis: { 主体: 刻痕铜钱, 风格: 手绘水彩, 色调: 暖铜, 构图: 物件三视, 情绪: 怀念, 适用场景: 关键道具特写 }
  audio: { 标志性声音: "" }        # 有独特音效才填
  setup: 场景2 Beat 2 向导掏出刻痕铜钱  # 有伏笔时记录初见和再次出现的位置
  payoff: 场景5 Beat 1 守林人认出边缘刻痕
  象征: 父子未竟之约
  items:
    - label: ""
      prompt: 边缘有一道刻痕的旧铜钱，三视正交 + 1–3 细节特写（刻痕/包浆）
      ref_image: prop_铜钱_v1.png
```

### 6.2 屏幕 / UI 文字物料（object 的例外形态）

> 逐字登记已确认的屏幕文字和出现位置，供后期合成。未确认的文案标待定。
> **例外规则**：UI object **不出图、不继承 render_style、无 style_ref / view_spec / analysis / items**——只有文案 + 截图 ref，镜头里不让模型生成文字。

```yaml
- id: obj-ui-agent
  kind: object
  name: Agent 最终消息（屏幕文字）
  copy: |                         # 文案在素材阶段定稿
    任务已完成。
    你父亲的信，已送达。
  appears_at: 场景5 Beat 2
  ref_image: ui_agent_final_v1.png
```

---

## 七、集合 5 · 参考资料（有实际参考时填写）

> reference 实例**不出图**：只需 `name` + 借鉴信息，无 items/analysis/tags 要求。

```yaml
- id: ref-spirited-away
  kind: reference
  name: 千与千寻
  借鉴维度: 视觉（柔水彩质感）+ 节奏（留白）
- id: ref-scene-bonfire
  kind: reference
  name: 某片 · 雪夜篝火
  场景时间码: ""  # 能核对原片时再填
  借鉴什么: 篝火暖光在冷调里的处理，作 styleAnchor
```

---

## 八、写素材 prompt 的规则（指向共享文件，不内联）

> 六条图像 prompt 原理（差异化描述 / 主体优先 / 简洁 / 正面措辞 / 元素少 / 材质匹配渲染风格）+ render_style 替换测试，统一见 `asset-prompt-rules.md`（技能根目录，唯一正本）。本文件不复制正文，避免漂移。

---

## 九、提取 / 校验 / 护栏（按 kind 分档）

**提取**：只抽故事真实出现/明确隐含的——核心角色→character，主要设定→scene，剧情关键道具→object，画面要读的文字→object(UI)。不发明、不凑数。一实例一主体。name 用 `language`。

**校验（分档，不再"每实例"一刀切）**：

| kind | 必填 | 护栏 |
|---|---|---|
| 顶层 | story_title / language / render_style / style_anchor | — |
| visual_bible（锚） | 每视觉模式 item 的「曝光」写死；每 item.prompt 非空；世界设定字段（现实题材可标"无架空规则"） | items（视觉模式）≥1 |
| character / scene / object（实物） | name / description 非空、tags ≥1、analysis 6 维、style_ref、每 item.prompt 非空 | items 1–4 |
| object（UI 例外） | name / copy / ref_image / appears_at | 无 items |
| reference | name + 借鉴信息 | — |
| 全库 | 可出图实例 ≤ 24（reference 不计）；prompt <40 字 / 空 name / 同 kind 重名 → 提示重写 | — |

---

## 十、交付 td-02 前

核对实际出现的素材、视觉模式引用与文件名。人物嗓音、道具标志声、场景环境声或留白随对应实例交接。需要的制作信息仍缺失时说明影响，保留未定项。

---

## 十一、与产品工具的边界

本模板是人读的设定，不承诺产品自动 ingest、复制 render_style 或自动生成参考图。td-02 将这里的实体及视觉模式明确转换成 C2 assets.md（style-* / char-*-face 等）；之后按 asset_library 工具契约同步。世界观实例 id 与 C2 素材 id 可以不同，交接时列映射，不向生成工具提交 kind/view_spec/style_ref 等模板字段。

`ref_image` 只登记用户提供且可读取的真实文件。尚未生成的参考图标“待生成”，不把建议文件名当已有图；语言锚可先填。英文项目值与叙事使用英文；模板键名只是组织约定，不是落库 schema。
