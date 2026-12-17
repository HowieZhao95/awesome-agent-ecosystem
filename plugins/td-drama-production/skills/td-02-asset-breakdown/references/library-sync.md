# assets.md ↔ 素材库同步

> 何时读：每次同步前（首次同步、用户改了 assets.md、用户说素材库里改过、生成完成后回填）。工具参数以本文件为准，不要凭记忆拼。

## 1. 模型

- `assets.md` = **声明面**（要什么）；素材库 = **物化面**（有媒体的实物）。两边按 `itemId` 关联。
- 素材库**只收有媒体的条目**：`asset_library_write` 不能创建没有媒体的条目。没有媒体的声明留在 `assets.md`，`status: declared`，同步时只列入"待生成"。
- 素材库条目**没有 prompt 字段**：项目条目的 `description` 存声明 prompt。自动归档不保证有 description。
- 自定义信息写 `customMetadata`，读回时在条目的 `metadata.agent_custom` 下。
- 项目集合：每部剧一个，标题 `drama/<slug>`，在项目范围（`scope` 省略即项目范围）。

## 2. 用到的工具调用

| 目的 | 调用 |
|---|---|
| 找项目集合 | `asset_library_read` `{ "action": "list", "target": "collections", "query": "drama/<slug>" }` |
| 建项目集合（找不到时） | `asset_library_write` `{ "action": "create", "target": "collection", "title": "drama/<slug>", "category": "drama" }` |
| 列集合内条目 | `asset_library_read` `{ "action": "list", "target": "items", "collectionId": "<id>", "limit": 50 }`（`hasMore` 时将 `nextCursor` 作为下一次 `cursor`，保留原查询） |
| 读单条（完整 metadata、`mediaUrl`、`updatedAt`） | `asset_library_read` `{ "action": "get", "target": "item", "id": "<itemId>" }` |
| 物化（复制生成结果进项目集合） | 见 §4 |
| 改名称 / prompt | `asset_library_write` `{ "action": "update", "target": "item", "id": "<itemId>", "name": "…", "description": "<prompt>" }` |
| 换媒体（重新生成后） | `asset_library_write` `{ "action": "replace", "itemId": "<itemId>", "sourceItemId": "<新生成的 item id>", "sourceScope": "personal" }` |
| 标记过期 | `asset_library_write` `{ "action": "update", "target": "item", "id": "<itemId>", "customMetadata": { "dramaStatus": "stale" } }` |

列表结果里的 metadata / description 可能被截断，比对前对相关条目用 `get` 取完整数据。

## 3. 对账规则（逐条执行）

对 `assets.md` 每条声明：

先从本剧项目集合逐页查齐。列表是摘要，相关条目必须 get。先按 itemId 核实所属集合与媒体类型，失联时按 `metadata.agent_custom.dramaAssetId` 找唯一匹配。唯一则恢复关联，多条或归属不符停下核对。超时、无权限、列表未取完均不等于条目被删。

1. `status: deleted` → 若有 `itemId` 且条目存在：标记过期（不删除）。
2. 没有 `itemId`，或 `itemId` 在素材库里已不存在：
   - 有 `sourceItemId` → **物化**（§4），原因分别为"新增" / "条目丢失重建"。
   - 没有 `sourceItemId` → 列入**待生成**，不写素材库，`status` 保持 `declared`。
3. 有 `itemId` 且条目存在：比较 `name` 与 `prompt`（= 条目 `description`）。
   - 一致仍要比对实际媒体与音色，按 §7 处理。
   - 不一致 → `updatedAt` 更新的一方胜出（相同时声明胜出）：
     - 声明胜出 → `update` 条目的 `name` / `description`；若改的是 `prompt` 且条目已有媒体，把该条 `status` 设为 `stale`（媒体是按旧 prompt 生成的），提示用户可重新生成。
     - 素材库胜出 → **回写**：把条目的 `name` / `description` 写回声明，声明的 `updatedAt` 改为条目的 `updatedAt`。如果改的是 prompt 且没有已核实的新生成媒体，标 `stale`，不把更改描述当已重生成。名称变化本身不使媒体过期。
   - 若声明有 `syncedAt`，且两边的修改时间都晚于它 → 这是**冲突**。列出两版和建议，未取得选择前不覆盖，其他无冲突项可继续。

对素材库项目集合里的条目：`metadata.agent_custom.dramaAssetId` 指向的 id 在 `assets.md` 里已不存在（或已 `deleted`）→ 标记过期并告诉用户。

执行前（用户干预模式）先把 新增 / 待生成 / 更新 / 回写 / 标记过期 / 冲突 六组列给用户确认；全自动模式直接执行后汇报。**删除素材库条目必须用户明确同意**，工具的 `delete` 不可撤销。

## 4. 物化一条声明

```json
{
  "action": "create",
  "target": "item",
  "collectionId": "<项目集合 id>",
  "sourceItemId": "<sourceItemId>",
  "sourceScope": "personal",
  "name": "<name>",
  "description": "<prompt>",
  "sceneCategory": "<见下表>",
  "tags": ["drama/<slug>", "<category>", "<spec>"],
  "customMetadata": {
    "dramaAssetId": "<id>",
    "category": "<category>",
    "spec": "<spec>",
    "refs": ["<仅当声明有 refs>"],
    "styleAnchorRef": "<仅当声明有>",
    "kind": "<仅声音：等于 spec>"
  }
}
```

`sceneCategory`：`style` → `vibe`，`character` → `character`，`scene` → `environment`，`prop` → `object`，`sound` → `unknown`。媒体类型由来源条目决定（声音为 audio，其余为 image）。音色设计产出的 `voiceId` 及已审定试听原句写进 `customMetadata.voiceId` 和 `customMetadata.previewText`。只在有实际值时写入。

## 5. 记录生成结果（生成完成后）

1. 取 `get_job_status` 本次 COMPLETED 的原始 snapshot。普通生成会在项目和个人范围归档。指定目标回写的任务先查目标，不能假定另有副本。
2. 个人范围 list 集合“AI 生成”，核实 `metadata.auto_archive`（单条 get）。逐页按 filePath 和媒体类型定位候选，再逐项以 personal 范围 get。核对 `metadata.generation_id` 等于 taskId、`source_output_index` 等于原始 artifacts 下标、路径和类型一致。不按时间、名称或提示词认领。
3. 在本 Skill 目录用 `node scripts/reconcile.mjs`，标准输入 JSON `{task,items}` 分别取原始 snapshot 和个人库完整条目数组。按返回的 sources 选审定变体，blocked 不写。voice-profile 提供 voiceId，试听 audio 提供 sourceItemId，不能把音色 ID 当成库条目 ID。无试听先核实或另行获准配音。
4. 新建按 §4。更新用 replace 后再 update 项目条目，补齐已审定名称、描述及 customMetadata（含新 voiceId、dramaStatus）。先 get 对账，再回填 sourceItemId 与 synced。写一半中断先比对实际路径，只补缺的步骤。

## 6. 收尾（每次同步后）

- 物化成功 → 回填 `itemId`，`status: synced`。
- 每条被处理过的声明：`get` 一次条目，回填 `mediaPath` = `filePath`（必须是相对 storage path），把 `syncedAt` 设为条目当前的 `updatedAt`；库更换媒体时回写 mediaPath / updatedAt / syncedAt，保留 itemId / sourceItemId。
- 保存 `assets.md`（刷新 frontmatter 的 `updatedAt`，`version` +1）。
- 对用户汇报：新增 / 更新 / 回写 / 标记过期 / 冲突 / 待生成 各几条，待生成列出 id。

## 7. 媒体替换与失败恢复

素材库更换媒体仍使用原 itemId，assets.md 的 mediaPath 回填 get 返回的 filePath（相对存储路径），不写 mediaUrl 或本机路径。同步时 get 核对 filePath/类型及 metadata.agent_custom：只是换媒体而名称/prompt未变，声明保留 itemId，刷新 syncedAt；无法证明新媒体符合声明则保留 stale 并报告。itemId 为媒体条目权威，mediaPath 为已核实的相对媒体快照；sourceItemId 留历史来源。

sourceItemId 仅表示来源，不是“待替换命令”。重新生成替换必须由本次完成任务的证据触发；一次 replace 成功后续同步不得重复 replace。写入失败不提前填 itemId/syncedAt、不把 status 改为 synced；回执不明先 get/list 对账。删除 tombstone 仍被其他 active refs 引用时先列阻塞，获授权改引用后再标过期，不静默删除依赖。

同步编辑只改目标 YAML 条目和 frontmatter；用户旁注不删、不搬、不翻译。serializeAssetsMarkdown 的缺省标题为中文，英文首建传 `{ language: "en" }`；它仅可用于首建规范文件，不用于覆盖有旁注的已有文件。

本地项目复制的云素材可用返回的 mediaUrl。纯本机未上传的 `design/desktop/local/` 路径没有公开地址，禁止拼接。获得上传授权后按 `aigc-generation` 处理真实工作区来源，未就绪列待补。

## 8. 更新引用

按绑定范围读取完整导演台，取 shots 与本剧项目集合的完整 get 结果 items。用同一脚本输入 `{shots,items}`，检查返回的 operations 和 blocked。只在已授权范围给每条变更补上 `ifMatch`（最新 inspect 的 `result.revision`）再经 td-03 apply 写变更，回读源版本和实际引用。未声明来源的旧镜按已核实 itemId 初始化，不能从自然语言猜。缺失或重复时先核对，不继续付费生成。
