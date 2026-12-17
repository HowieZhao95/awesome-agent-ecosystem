---
file_id: B8-pbr-material
covers: [B22, B23, B24, B25]
category: 物理材质类 / PBR 渲染
severity_default: warning
applies_to: [图像]
---

> 本文策略是表达检查与经验例子，不是已证实的模型内部机制、训练集统计或成功率。不得据此覆盖用户关键动作/身份/方向，不承诺效果。工具能力只读运行时；示例里的平台外工具不等于 thusDesign 支持。


# B 类物理材质(B22-B25):PBR 渲染语言

> 这一类原理处理**质感、材质、真实感**问题。
>
> 核心:用 3D 渲染的专业术语(PBR / roughness / fresnel / SSS)代替文学形容词("超有质感""精致"),效果天差地别。

---

> 📌 **输出格式说明**:本文件中"诊断输出格式"或类似段落的示例仅说明**该原理在哪些场景命中、应给什么建议**,不代表 Claude 的最终输出格式。Claude 输出建议清单时**严格按 `references/templates/advice-format.md` 的分条格式**(不用 H3 标题、不用"诊断报告"结构)。


## 何时加载本策略

```
触发条件:
- prompt 涉及"质感""材质"
- prompt 含"金属/木头/玻璃/皮革/布料/食物"等具体材质
- prompt 含"真实感""electric vibe""高级感"等虚词
- prompt 含"8k""photorealistic""ultra detailed"等无效堆砌
- 商品图、产品渲染、概念设计需求
```

---

## 描述层级总图(回顾 B12)

```
Level 1(虚词)        — 形容词堆砌            — "电影感""超级精致"
Level 2(具象化)      — 视觉描述              — "暗色调,主角站在右下"
Level 3(专业语言)    — 摄影术语              — "85mm f/1.4, low-angle"
Level 4(物理参数)    — 渲染管线词            — "PBR, fresnel, AO 0.6"  ← 本策略文件
                                              ↑
                                        质感类描述天花板
```

---

## B22 PBR 物理参数 > 文学形容词 🌟

### 触发检测

```
🔴 高优先级触发(必扫):
- "金属感""金属质感""metallic"
- "玻璃感""透明感""glass"
- "丝绸感""光滑感""silk"
- "高级感""premium"
- "质感超好""非常有质感""超有质感"
- "ultra realistic""photorealistic"

🟡 任何"X 感"的描述都可能命中
```

### 是什么问题

文学形容词在模型看来是**模糊的训练集均值**,只能给"塑料感"。专业术语(PBR / roughness / fresnel)在训练集里有海量精确标注的 3D 渲染图,效果天差地别。

### 为什么是问题

```
"超有金属质感" → 模糊词,训练对齐弱
   ↓
"PBR brushed metal, roughness 0.2, anisotropic highlights"
   ↓ 每个术语都对应大量精确标注的 3D 渲染图
   ↓ 训练对齐极强,模型立刻知道你要什么
```

PBR (Physically Based Rendering) 是 2014 年后游戏/影视行业标准管线:
- ArtStation / Marmoset 上几百万张 3D 渲染图都用 PBR 标注
- Unreal / Unity 引擎导出图都带这些参数
- AI 训练集里这些图占比极大

### 修正方案(术语速查)

#### 反射 / 高光类

```
基础术语:
- PBR shading / physically based rendering
- metallic 0.8(金属度,0=非金属,1=纯金属)
- roughness 0.3(粗糙度,0=镜面,1=漫反射)
- anisotropic highlights(各向异性高光,拉丝金属/头发)
- fresnel reflection(菲涅尔效应,边缘反光)
- specular falloff / highlight rolloff(高光滚降)
- subsurface scattering / SSS(次表面散射,皮肤/蜡/玉)
```

#### 光照类

```
- ambient occlusion / AO(环境光遮蔽)
- global illumination / GI(全局光照)
- bounce light / indirect lighting(间接光)
- contact shadow(接触阴影)
- volumetric lighting(体积光/丁达尔效应)
```

#### 细节类

```
- micro-scratches(微划痕)
- pore-level detail(毛孔级细节)
- weave pattern(织物纹理)
- surface imperfections(表面瑕疵)
```

### 案例对照

```
任务:科幻机甲

❌ 文学版:
"非常有金属质感的科幻机甲,超级精致,
 高级感拉满,质感强烈"
→ 普通的塑料感机甲

✅ PBR 版:
"sci-fi mech, PBR worn metal panels,
 mixed roughness 0.3-0.6,
 anisotropic brushed highlights,
 fresnel rolloff on edges,
 exposed rivets, AO darkening in panel gaps"
→ 真正的金属质感
```

### 各类材质的 PBR 模板

```
金属(metal):
"PBR brushed metal, low roughness 0.2,
 anisotropic highlights, fresnel falloff"

皮肤(skin):
"subsurface scattering, pore-level detail,
 peach fuzz, oil sheen on T-zone"

布料 - 丝绸(silk):
"silk fabric, anisotropic specular,
 weave pattern visible at macro,
 slight wrinkle shadows"

布料 - 皮革(leather):
"full-grain leather, visible pores,
 slight stretch marks, semi-matte finish,
 edge polish wear"

玻璃(glass):
"glass with fresnel reflection,
 faint internal reflection,
 micro-scratches, dust on surface"

木头(wood):
"oak wood, visible grain, semi-gloss varnish,
 edge wear, slight dust accumulation in joints"

食物(food):
"moisture sheen on surface,
 subsurface translucency,
 condensation droplets,
 soft AO under plate"
```

### 诊断输出格式

```markdown
### 🟡 [B22] 文学形容词描述材质

**问题定位**:你 prompt 里用 "X 感""超 Y" 等文学词描述材质
**依据**:文学词训练对齐弱,只能给塑料感;PBR 词有 3D 渲染图精确标注
**建议**:升级到 Level 4 PBR 描述

**升级示例**:
"超有金属质感" → "PBR brushed metal, roughness 0.2, anisotropic highlights, fresnel falloff"

[根据具体材质给出对应模板]
```

---

## B23 真实感 = 不均匀性

### 触发检测

```
触发场景:
- 用户想要"真实感""photorealistic"但效果像 CG
- prompt 含 "perfect/pristine/spotless/clean"
- 用户问"为什么我的图看起来像塑料"
- 用户加了 "8k masterpiece" 但还是假
```

### 是什么问题

要让图看起来像真实摄影而不是 CG 渲染,**关键不是加分辨率,是加瑕疵和不均匀**。

### 为什么是问题

```
训练集的两类图:
- CG 渲染图:边缘锐利 + 颜色均匀 + 表面完美
- 真实摄影:有瑕疵 + 有不均匀 + 有噪点

模型学到:
- 描述"完美" → 倾向 CG 风格
- 描述"瑕疵" → 倾向摄影风格
```

现实的物理逻辑:
> 现实里一个大型机械,不可能所有地方都一模一样:
> - 有的面板更新一点
> - 有的地方更旧一点
> - 有的地方容易积灰
> - 有的地方经常被擦拭
> 这就是粗糙度变化。

### 修正方案(瑕疵清单)

```
表面状态变化:
- uneven roughness distribution
- mixed surface states
- worn areas vs polished areas

环境痕迹:
- dust accumulation in recesses
- grime in seams
- water stains
- oil sheen on touched surfaces

时间痕迹:
- paint chipping at corners
- edge wear
- oxidation patina
- fading in sun-exposed areas

人为痕迹:
- fingerprints on glass
- handle polish from use
- scratches near hinges
```

### 案例对照

```
任务:复古老相机产品图

❌ 完美版:
"vintage camera, perfect condition, pristine,
 8k photorealistic, masterpiece"
→ 像新生产的"做旧风"塑料玩具

✅ 瑕疵版:
"vintage Leica camera, brass body with patina,
 leather wrap with edge wear,
 dust in lens crevices, fingerprints on body,
 paint chip near dial, polished area on shutter button,
 uneven aging across surfaces"
→ 真正有故事的老相机
```

### 诊断输出格式

```markdown
### 🟡 [B23] 描述太"完美",反而像 CG

**问题定位**:你 prompt 里强调 "perfect/pristine/clean"
**依据**:"完美"是 CG 渲染图的特征,真实摄影一定有不均匀
**建议**:加瑕疵描述

[给出对应材质的瑕疵词]
```

---

## B24 微观细节 > 宏观描述

### 触发检测

```
触发场景:
- 人像、产品、动植物特写
- 用户希望"近距离感""真实感"
- 用户用 "high detail" 但效果不真实
- 涉及皮肤、布料、植物、食物等需要纹理的对象
```

### 是什么问题

描述肉眼**几乎看不见**的微观细节,反而让图看起来更真实。

### 为什么是问题

> 现实里肉眼不一定会注意到,但摄影机近看会有的小纹理。
> 去看看你们家的车门子就懂了。

人眼会自动忽略很多细节,但相机不会。所以**真实摄影 = 比肉眼看到的更多细节**。

模型对"近距细节"和"远距形态"用不同的 attention 区域响应:
- 远距形态 → 全局 attention(整体构图)
- 近距细节 → 局部 attention(纹理)

明确描述微观细节 → 激活局部 attention → 模型生成纹理。

### 修正方案

```
皮肤:
- pore-level detail
- peach fuzz(汗毛)
- subtle skin texture
- oil sheen on T-zone

布料:
- weave pattern visible at macro
- fabric fibers
- thread texture
- micro-wrinkles

金属:
- brushed micro-grain
- polish swirl marks
- micro-scratches
- patina texture

植物:
- leaf vein detail
- water droplets
- pollen on petals
- micro-fuzz on stems
```

### 案例对照

```
任务:人像特写

❌ 宏观版:
"woman portrait, beautiful skin,
 photorealistic, high detail"
→ 像化了 2 小时妆的塑料假人

✅ 微观版:
"woman portrait, natural skin with pore-level detail,
 fine peach fuzz on cheeks,
 subtle oil sheen on T-zone,
 individual eyelashes visible,
 slight skin imperfections (small mole, freckles)"
→ 像真实摄影
```

---

## B25 光的物理行为

### 触发检测

```
触发场景:
- 用户描述光照(打光/光线/阴影)
- 用户用 "soft lighting""beautiful light" 等模糊词
- 用户描述了光位置但没描述光行为
- 涉及反光、透明、半透明物体
```

### 是什么问题

描述光的**物理行为**(菲涅尔/AO/GI/高光滚降),不是描述光的**位置**(从左边来/从上面来)。

### 为什么是问题

```
描述位置(初级):
"光从左边来" → 模型加个亮斑在左边 → 塑料感
"顶光" → 模型加个亮斑在顶部 → 塑料感

描述行为(进阶):
"fresnel reflection" → 边缘自然反光,符合物理
"AO darkening in recesses" → 凹陷处自然变暗
"specular falloff" → 高光从亮到暗自然过渡
→ 真实感
```

这就是"贴图思维 vs 渲染思维":
- 旧 prompt 思维:像贴图画画一样,简单加个亮斑高光
- 新 prompt 思维:像 3D 渲染管线一样,描述光的物理行为

### 光的物理常识

```
真实世界的光:
1. 光会反弹(GI)
   不是只有"被光直接照到的地方"才亮

2. 缝隙处更暗(AO)
   光进不去的地方自然变暗

3. 边缘有反光(Fresnel)
   斜看物体时,边缘反光更强

4. 高光不是突变(Rolloff)
   从亮到暗是渐变,不是突然黑下去

5. 暗部不是死黑(Detail in shadows)
   暗部仍有信息,因为有 GI 反弹光
```

### 修正方案

```
基础光描述(初级):
- soft lighting / hard lighting
- key light from upper right
- rim light from behind

光的物理行为(进阶):
- fresnel reflection on edges
- ambient occlusion in seams
- global illumination bounce
- soft specular falloff
- volumetric lighting in dust
- chromatic aberration on highlights
- subsurface scattering on translucent areas

避免数码味:
- no pure black, retain shadow detail
- no pure white, soft highlight rolloff
- film-like dynamic range
```

### 案例对照

```
任务:玻璃瓶产品图

❌ 初级:
"glass bottle, soft lighting,
 photorealistic"
→ 假玻璃,像塑料

✅ 物理行为版:
"glass bottle with full PBR rendering,
 fresnel reflection on edges,
 internal refraction visible,
 caustic light patterns on surface,
 ambient occlusion under base,
 soft specular rolloff on body,
 dust particles catching volumetric light,
 no pure black in shadows"
→ 真实玻璃质感,广告级
```

---

## PBR 万能模板:虚词升级到 Level 4

```
[原始虚词写法]
"超级有金属质感的机甲"

↓ 升级到 Level 4

[Level 4 PBR 写法]
"PBR worn metal mech, mixed roughness 0.3-0.6,
fresnel rolloff on edges, anisotropic highlights on brushed surfaces,
exposed rivets, AO darkening in panel gaps,
GI bounce light from environment,
micro-scratches, paint chipping at corners,
no pure white, soft highlight rolloff"
```

---

## 物理材质类扫描清单

```
☐ 1. 虚词扫描(B22)— "X 感""超 Y""高级感"
☐ 2. 完美词扫描(B23)— "perfect/pristine/clean"
☐ 3. 微观缺失扫描(B24)— 涉及皮肤/布料/植物但没微观词
☐ 4. 光行为扫描(B25)— 涉及光照但只描述位置
☐ 5. 8k 堆砌扫描 — "8k masterpiece" 等无效词
```

---

## 边界与例外

### 不是所有图都需要 PBR

- 卡通/动漫风格 → 不要加 PBR(会变成 3D 风)
- 抽象艺术 → 不要加 PBR
- 简笔画/涂鸦 → 不要加 PBR

### PBR 词用多少合适

```
基础(2-3 个):
"PBR + roughness + AO"
→ 适合多数场景

进阶(5-7 个):
基础 + fresnel + GI + 微观细节
→ 适合产品图/概念设计

完整(10+ 个):
进阶 + 所有材质细节 + 光行为
→ 适合广告级渲染
```

### 不要喧宾夺主

PBR 词是**辅助主体**的,不是**取代主体**。如果整段都是 PBR 词,主体描述被淹没,反而不好。

```
❌ 全是 PBR:
"PBR rendering, brushed metal roughness 0.2, fresnel falloff,
 AO darkening, GI bounce light, micro-scratches, ..."
→ 不知道在画啥

✅ 主体 + PBR:
"sci-fi mech, [主体描述],
 PBR shading, brushed metal panels, fresnel falloff"
→ 主体清晰,质感专业
```
