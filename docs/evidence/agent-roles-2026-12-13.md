# Agent 角色文本验收 · 2026-12-13

范围为 `data/catalog-manifest.json` 中列出的 8 份纯文本。维护者确认这批角色用于本地候选和双端验收。该确认不包含推送、合并或公开发布。上架所需的仓库审核与固定版本发布仍单独执行。

- Agency Agents 固定到 `dca2ec4dfad654e7e0b355786aa79566ecdeb7d1`。归档根目录和文件摘要已核对。按同一提交的 LICENSE 保留 MIT 声明。选取角色身份、主要职责和关键规则，排除后续的命令示例和特定文件依赖。
- OpenClaw 只选官方仓库列出的三个 0.1.5 版本。按原始 tarball 核对官方目录的 SHA-256 和各自的 package.json。三个包均声明 MIT，选取 CLAW.md 的独立正文。未使用附属工作区、示例、头像和运行配置。
- 每个角色在独立进程和临时项目中通过字段校验、设备端角色解析和 Bun 原生子任务。确定性模型接收的子任务指令包含该项完整正文和本角色的本地测试标记，同行目录的未授权会话看不到该角色。八次均完成。未进行付费模型能力评测。
- 目录将这些检查标注为角色文本可供宿主使用。它们不代表完整上游工作区已安装，也不证明每个上游功能可用。下一次正文、版本或授权变化需要重新比对和验证。

| 资源 | 已核对的指令摘要前缀 |
| --- | --- |
| `agent_aa_ui_designer` | `34d61c35` |
| `agent_aa_ux_researcher` | `888a6614` |
| `agent_aa_brand_guardian` | `9950bdb8` |
| `agent_aa_visual_storyteller` | `ff6fc2bd` |
| `agent_aa_image_prompt` | `d22c3c17` |
| `agent_oc_accessibility` | `5e0cc82d` |
| `agent_oc_content_operations` | `2091af8a` |
| `agent_oc_product_manager` | `88610eb8` |
