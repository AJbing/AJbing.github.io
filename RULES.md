# 文档整理规则（RULES）

> 以后当用户要求“整理文档”或“push”时：读取 `inbox/` 或用户提供的内容 → 整理为标准 Markdown（代码块标注语言，顶部含 title/date/tags）→ 英文小写短横线命名并放入 `docs/` 对应分类 → 同步更新 `docs/.vitepress/config.mts` 的 sidebar → 执行 `git add .`、`git commit -m "docs(<分类>): <说明>"`、`git push`。

## 分类目录对照

| 分类 | 目录 | `<分类>` commit 前缀示例 |
| --- | --- | --- |
| 前端与可视化（前端、Canvas、Three.js） | `docs/frontend/` | `docs(frontend): 新增 Canvas 动画笔记` |
| 游戏开发（Unity、Cocos、设计文档） | `docs/gamedev/` | `docs(gamedev): 补充战斗系统设计` |
| AI 与工具（Python、AI 工具、项目总结） | `docs/ai-notes/` | `docs(ai-notes): 整理 Agent 工具调研` |
| 踩坑记录与排查 | `docs/troubleshooting/` | `docs(troubleshooting): 记录构建报错排查` |

## 文档格式约定

- 顶部 YAML Frontmatter 至少包含 `title`、`date`（`YYYY-MM-DD`）、`tags`。
- 代码块必须标注语言，例如 ` ```ts `、` ```python `、` ```bash `。
- 文件名使用英文小写短横线命名，例如 `canvas-animation-basics.md`。
- 新增文档后务必同步 `docs/.vitepress/config.mts` 中对应分类的 `sidebar.items`，并保证链接与文件路径一致。
