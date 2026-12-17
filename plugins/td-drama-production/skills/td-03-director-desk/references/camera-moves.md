# 景别与运镜枚举（shotConfig 的唯一合法值）

`director_desk_apply` 对 `shotConfig` 做**严格**校验：枚举值写错（如 `track-in`、`dolly-in`、`closeup`）整批请求被拒，不会被"猜"成近似值。只用下面列出的值，逐字抄写。

### shotType（12 个）

`shotType` / `startShotType` / `endShotType` 都用这组值。前 7 个是**景别序列**（带序号，参与运镜联动）；后 5 个是**机位类**（不在序列里，不联动）。

| 值 | 序号 | 中文 | 典型用途 |
|---|---|---|---|
| `extreme-wide` | 0 | 大全景 | 建立环境、渺小感 |
| `wide` | 1 | 全景 | 人物全身与环境关系 |
| `medium-wide` | 2 | 中全景 | 走位、动作 |
| `medium` | 3 | 中景 | 对白、日常叙事 |
| `medium-close` | 4 | 中近景 | 情感对白 |
| `close-up` | 5 | 特写 | 表情、关键道具 |
| `extreme-close-up` | 6 | 大特写 | 眼睛、手指、物件细节 |
| `bird-eye` | — | 鸟瞰 | 全知视角、压迫 |
| `low-angle` | — | 仰拍 | 威严、力量 |
| `dutch-angle` | — | 荷兰角 | 不安、失衡 |
| `pov` | — | 主观视角 | 代入 |
| `over-shoulder` | — | 过肩 | 对话关系 |

`shotType` 是旧字段，写成与 `startShotType` 相同即可。

### cameraMove（17 个，含 endShotType 联动 delta）

一镜只有**一个**运镜。delta 取自画布编辑器的联动表 `CAMERA_MOVE_LINKAGE`（`packages/design-system/components/ExCanvas/tldrawEx/shotConfigBlock/constants.ts`），是界面改运镜时建议落幅景别怎么变的数值；写入时不校验这个组合，但你必须照它填，保持镜头自洽。

| 值 | delta | 中文 | 常见用法 |
|---|---|---|---|
| `static` | 0 | 固定 | 对白主力、沉稳 |
| `push-in` | +2 | 推 | 聚焦、紧张递进 |
| `zoom-in` | +2 | 变焦推 | 突然聚焦（与 push-in 同 delta） |
| `crane-down` | +1 | 降 | 情绪下沉，画面略变紧 |
| `pull-out` | -2 | 拉 | 揭示全貌、疏离、收尾 |
| `zoom-out` | -2 | 变焦拉 | 突然远离 |
| `crane-up` | -1 | 升 | 升华、开场，画面略变松 |
| `pan-left` | 0 | 左摇 | 环顾空间 |
| `pan-right` | 0 | 右摇 | 环顾空间 |
| `tilt-up` | 0 | 上摇（仰） | 仰望、揭示高度 |
| `tilt-down` | 0 | 下摇（俯） | 俯视 |
| `track-left` | 0 | 左移 | 跟随、探索 |
| `track-right` | 0 | 右移 | 跟随、探索 |
| `handheld` | 0 | 手持 | 紧张、真实 |
| `steadicam` | 0 | 斯坦尼康 | 流畅跟随 |
| `orbit` | 0 | 环绕 | 亮相、仪式感 |
| `drone` | 0 | 航拍 | 宏大、俯瞰 |

> `crane-down`（降）是 **+1**（变紧），`crane-up`（升）是 **-1**（变松），与"上升=靠近"的直觉相反，照表抄。

### 算 endShotType

1. `startShotType` 是机位类（`bird-eye` / `low-angle` / `dutch-angle` / `pov` / `over-shoulder`）→ `endShotType` = `startShotType`。
2. 否则 `endShotType` = 景别序列里 `startShotType` 序号 + 该运镜 delta，**越界夹到 0 或 6**（不是错误）。

| startShotType | cameraMove | endShotType |
|---|---|---|
| `wide` (1) | `push-in` (+2) | `medium` (3) |
| `close-up` (5) | `push-in` (+2) | `extreme-close-up` (6，夹到顶) |
| `medium-wide` (2) | `crane-down` (+1) | `medium` (3) |
| `extreme-wide` (0) | `pull-out` (-2) | `extreme-wide` (0，夹到底) |
| `pov` | `handheld` | `pov`（机位类不联动） |

### 机位 × 运镜搭配（摄影经验，非系统规则）

| startShotType | 常见搭配 | 容易别扭 |
|---|---|---|
| `bird-eye` | `tilt-down` / `crane-up` / `crane-down` / `drone` / `orbit` / `static` | 水平 `track-*` / `pan-*` |
| `low-angle` | `tilt-up` / `push-in` / `pull-out` / `static` / `crane-up` | 大幅 `track-*` |
| `pov` | `handheld` / `steadicam` / `push-in` / `static` | `crane-*` / `drone` / `orbit` |
| `over-shoulder` | `static` / `push-in` / 轻微 `pan-*` | `crane-*` / `drone` |
| `dutch-angle` | `static` / `push-in` / `handheld` | `pan-*` / `track-*` |

### 不是运镜的东西

"快切""抽帧""闪白""升格/慢动作""定格"是剪辑或速率技法，**不写进 `cameraMove`**：`cameraMove` 保持该镜真实的相机运动（多数是 `static`），技法写进 `shotConfig.notes`（如 `升格 50%`、`剪辑取 1s 快切`）。
