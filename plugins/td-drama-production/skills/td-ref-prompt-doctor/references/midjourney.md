---
file_id: M-midjourney
category: Midjourney 专用用法
applies_to: [图像]
note: 使用 Midjourney 模型生成图片前必读。这是「用法」章节，不是诊断策略。
---

# Midjourney 使用方法（平台 = APIFrame）

> **何时读**：用 **midjourney** 模型生成图片、或诊断 MJ prompt 时（写 prompt 前）。其它图像模型不适用本章。
> 真相源：`packages/ai/lib/models-config.ts` 的 `midjourney` 条目与 `packages/ai/lib/media/providers/apiframe.ts`。

## 0. 能力边界

| 能力 | 支持？ |
|---|---|
| 文生图（纯文字） | ✅ 一次固定出 **4 张** |
| 画幅比例 | ✅ `1:1` `16:9` `9:16` `4:3` `3:4` `3:2` `2:3` `21:9`，走 `options.aspectRatio` |
| 任何参考图（风格参考 / 角色一致性 / 改图 / 多图融合 / 姿势迁移） | ❌ 不支持（`maxReferenceImages: 0`） |
| 分辨率 / 版本 / 质量选择 | ❌ 不可选（固定 1k，版本由平台决定） |

**推论**：要"保留构图""换视角""改局部""多图合成""角色一致"→ **别用 MJ**，改用 Gemini / GPT-Image / Seedream。MJ 的强项是**从零文生图的艺术风格与氛围**，适合风格探索与氛围图。

## 1. 平台实际只传两样东西

APIFrame 接口只接收 **prompt** 与 **aspect_ratio**。因此：

- 画幅用 `options.aspectRatio` 传，**不要**在 prompt 里写 `--ar`。
- `--niji` / `--s` / `--c` / `--weird` / `--v` / `--q` / `--sref` / `--cref` 等 MJ 参数**没有被平台解析**，写进 prompt 只会作为原文透传，**效果不保证**。默认不写；用户坚持要写时说明"可能不生效"。

## 2. Prompt 正文怎么写

英文自然语言，按 **主体 → 场景 → 材质/质感 → 光影 → 氛围 → 风格** 组织，30–100 词最佳。具体视觉描述 > 抽象虚词；可用相机/镜头语言。不写 markdown。

仍受本 skill 通用原理约束：A2 虚词（"8k/完美/masterpiece"）、A3 精确数量（严格数量须验图）、B12 拒绝虚词（"电影感/高级感"→ 换具体视觉词）、B22 用具体材质词。

## 3. 生成前检查清单

1. 任务是"纯文生图"吗？需要任何参考图 → **换非 MJ 模型**。
2. prompt 是 30–100 词英文、结构清楚、无虚词、无 `--` 参数。
3. 画幅放 `options.aspectRatio`（只能取上表的值）。
4. 告诉用户一次会出 4 张；计费以产品预估为准。

## 案例

输入意图：赛博朋克城市夜景，要梵高笔触、超宽封面
输出：prompt = `Sprawling cyberpunk metropolis at night rendered in bold Van Gogh-style impasto brushstrokes, swirling luminous skies over neon-lit skyscrapers, rain-slicked streets reflecting electric blue and magenta, thick expressive paint texture, dramatic atmosphere`；`options.aspectRatio = "21:9"`。
