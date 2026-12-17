# Prompt Doctor 提示词医生

> AIGC **自然语言 prompt** 诊断与优化 skill。基于 22 条表达检查策略 + 策略库管理,系统化诊断和优化。

---

## 适用范围

平台 Midjourney 纯文生图也覆盖，实际能力见 references/midjourney.md；视频优化版按 td-ref-camera-direction 的自然语言镜头格式。

✅ **覆盖**:Nano Banana / Gemini / Veo / Sora / Kling / GPT-Image 等以自然语言为主要交互的现代生成模型。

❌ **不覆盖**:SDXL / Flux 等涉及 CFG / Sampler / denoise 等参数的传统工具。

---

## 这个 skill 解决什么问题

- 写完 prompt 不知道好不好 → 给**问题清单**+ 优化版
- 想让 prompt 更好但不知道怎么改 → 给**直接可用**的修正版
- 出图不对找不到原因 → **三步修正法**(B21 翻车根因诊断)

---

## 怎么用

直接对话触发,不需要特殊命令:

```
"帮我看看这个 prompt:[你的 prompt]"
"帮我优化:[你的 prompt]"
"为什么我生成的图总是不对?这是我的 prompt:..."
```

输出格式是**分条建议 + 优化版**,不是审查报告。

### 输出示例

```
4 个优化点(主要问题在多主体属性纠缠和虚词堆砌):

1. 🚨 **多主体属性会互换** [B8]
   原:girl with red hat and a man with blue shirt
   改:Left: woman with red hat. Right: man in blue shirt.
   理由:多主体多属性 可能漂移到错主体

2. ⚠️ **风格词压主体** [B9]
   原:Cyberpunk style 在最前
   改:in cyberpunk style 放最后
   理由:强风格词放最前会淹没主体

3. ⚠️ **虚词无效堆砌** [A2 + B12]
   原:8k masterpiece / ultra detailed / perfect
   改:全部删除,改成具体视觉要素

4. 💡 **可加镜头/光影** [B11](可选)

---

**优化版**:
```
[完整修正后的 prompt]
```
```

---

## 核心特性:策略库管理 ⭐

**所有原理保存在独立文件里,便于持续更新和扩展,不需要改 SKILL.md 主流程**。

### 策略库结构

```
td-ref-prompt-doctor/
├── SKILL.md                      ← 主流程(很少改)
├── README.md                     ← 本文档
├── references/
│   ├── principles/               ← ⭐ 策略库(可独立更新)
│   │   ├── index.md              ← 策略索引
│   │   ├── A-model-limits.md     ← A2/A3/A5/A6
│   │   ├── B2-attention.md       ← B3-B9(7 条)
│   │   ├── B3-description.md     ← B10-B12
│   │   ├── B4-video.md           ← B13-B14
│   │   ├── B5-structure.md       ← B15-B16
│   │   ├── B6-annotation.md      ← B17-B20
│   │   ├── B7-correction.md      ← B21(翻车王炸)
│   │   └── B8-pbr-material.md    ← B22-B25
│   ├── workflows/
│   │   └── diagnose-workflow.md  ← 诊断流程
│   └── templates/
│       └── advice-format.md      ← 输出格式(分条建议)
```

### 当前策略库

```
22 条核心原理 / 8 个策略文件
- A 类(模型局限):4 条
- B 类(提示词工程):18 条 / 7 个子类
```

---

## 如何更新策略库

### 修改现有策略

直接编辑对应文件即可:

```
想改"关键词联想陷阱"(B4)?
→ 编辑 references/principles/B2-attention.md
→ 找到 "## B4 关键词联想陷阱" 那一节
→ 修改内容
→ 保存,完成
```

**不需要改 SKILL.md**,Claude 下次触发时自动加载新内容。

### 添加新策略

#### 步骤 1:确定归属

新策略属于哪一类?A 类(模型限制)还是 B 类某个子类?

#### 步骤 2:编辑/创建文件

**在现有子类追加**:在 `references/principles/B2-attention.md` 等文件末尾新增 `## B26 [新策略名]` 章节。

**新建子类**:在 `references/principles/` 创建新 md 文件,frontmatter 必须包含:

```yaml
---
file_id: B9-new-category
covers: [B26, B27]                    # 包含的策略编号
category: 新类别名
severity_default: warning
applies_to: [图像, 视频]
---
```

#### 步骤 3:在索引中注册

编辑 `references/principles/index.md`:
- 在"策略文件总览"表格添加新文件
- 在"22 条原理速查"对应类别下添加新原理

#### 步骤 4:完成

Claude 下次执行 td-ref-prompt-doctor 时:
1. 读 index.md → 知道有新策略
2. 根据触发关键词 → 加载新策略文件
3. 应用新策略到诊断流程

**整个过程不需要改 SKILL.md 或工作流文件**。

---

## 策略文件统一结构

所有策略文件遵循统一结构,Claude 用同一套逻辑扫描:

```yaml
---
file_id: <文件 ID>
covers: [<策略编号列表>]
category: <类别名称>
severity_default: <严重度>
applies_to: [<适用场景>]
---

# <子类标题>

> 📌 输出格式说明:Claude 实际输出按 templates/advice-format.md
> (本文件里的示例样式仅供参考)

## <策略编号 + 名称>

### 触发检测
[触发关键词清单]

### 是什么问题
[一句话定位]

### 修正方案
[具体写法]

### 案例对照
[错→对]

### 输出建议格式 / 该原理在最终建议清单里的呈现
[简短示例]
```

---

## 已废弃的原理(自然语言时代不再适用)

```
~~A1 解空间随机性~~        用户不接触 Seed 等参数
A4 精确文字        按实际产物验证，必要时后期合成
A7 长度上限        查当前工具/schema，不承诺无截断
~~B1 提示词是软推力(CFG)~~ 自然语言界面无 CFG 概念
~~B2 img2img denoise~~    自然语言界面无此参数
```

如果未来 Nano Banana 类模型暴露这些参数,可以重新加回策略库。

---

## 22 条原理全景

### A 类:需要实际验图的风险

| 编号 | 名称 | 严重度 |
|---|---|---|
| A2 | 统计平均效应 | warning |
| A3 | 数量精确性失效 | **critical** |
| A5 | 训练数据偏见 | warning |
| A6 | 手部解剖错误 | warning |

### B 类:提示词工程(写法决定)

| 编号 | 名称 | 子类 |
|---|---|---|
| B3 | 参考图+文字描述同内容 | 注意力陷阱 |
| B4 | 关键词联想陷阱 | 注意力陷阱 |
| B5 | 视觉代偿 | 注意力陷阱 |
| B6 | 注意力权重不平等 | 注意力陷阱 |
| B7 | 主体抢夺 | 注意力陷阱 |
| B8 | 概念纠缠 | 注意力陷阱 |
| B9 | 风格污染 | 注意力陷阱 |
| B10 | 角色 ID 用特征不用编号 | 描述类 |
| B11 | 专业镜头语言 | 描述类 |
| B12 | 拒绝虚词描述 | 描述类 |
| B13 | 时序锚点方向性(加减法) | 视频类 |
| B14 | 首尾帧锁动作 | 视频类 |
| B15 | 六维度结构化 | 结构类 |
| B16 | 剧本三段式 | 结构类 |
| B17 | 视觉标记 > 自然语言 | 标记类 |
| B18 | 颜色编码 = 对象身份证 | 标记类 |
| B19 | 严格遵循锁定语 | 标记类 |
| B20 | 标记 + 文字引用双层约束 | 标记类 |
| **B21** | **显性动作压制隐性逻辑** ⭐ | **翻车根因** |
| B22 | 用具体材质词不用文学词 | 材质类 |
| B23 | 真实感 = 不均匀性 | 材质类 |
| B24 | 微观细节 > 宏观描述 | 材质类 |
| B25 | 光的物理行为 | 材质类 |

---

## 安装

把整个 `td-ref-prompt-doctor/` 文件夹放进 Claude 项目的 skills 目录,Claude 会自动识别并在合适场景触发。

---

## 版本

```
版本:v2.0(自然语言时代精简版)
策略库版本:v5
原理总数:22 条
策略文件数:9(1 索引 + 8 策略)
```

---

## 致谢

策略库的原理来源:
- 9 篇 AIGC 创作者视频原理总结
- 学术论文(GECKONUM / ELA / Attend-and-Excite / I2VEdit 等)
- 实际 prompt 工程经验

> 这个 skill 的本质:把"经验积累"变成"可执行的诊断流程"。
> 让用户不需要自己记 22 条原理,Claude 帮你扫一遍。
