---
title: Cocos Creator 3.x 2D 休闲小游戏 MVP：状态机、对象池与 AI Agent + MCP 闭环开发实战
date: 2026-12-26
tags: [Cocos Creator, 游戏开发, 状态机, 对象池, MCP, AI Agent]
summary: 以经典 2D 塔防最小可行原型为通用案例，拆解 Cocos Creator 3.x 的状态机与对象池设计、多端适配与包体压缩，并用 MCP 打通「写代码 → 看报错 → 自修复」的 AI Agent 闭环开发流。
---

> **【TL;DR / 核心结论】** 2D 休闲小游戏 MVP 的技术考察点不是「玩法多炫」，而是**游戏循环稳定、状态流转可控、高频对象不触发 GC 抖动、多端适配与首包体积达标**。通用方案是用**有限状态机（FSM）管理全局流程**、用**对象池复用子弹/怪物/特效**、用**设计分辨率 + SafeArea 做横竖屏适配**，并通过 **MCP（Model Context Protocol）把 Cocos 编辑器节点树、组件属性、控制台日志暴露给 AI Agent**，形成「写代码 → 刷新编辑器 → 读报错 → 自修复」的工程闭环。人负责玩法状态机与性能预算的设计，Agent 负责脚本样板、资源管线与报错定位，复刻出一个可上线的作品集 Demo 只需 7 步。

## 一、经典业务场景与技术痛点

塔防 / 消消乐 / 跑酷是面试与作品集里最经典的 2D 休闲品类。以「塔防 MVP」为例：地图路径固定、玩家在格子上建塔、敌人沿路径行进、塔自动索敌发射子弹、敌人归零扣血、波次清空过关。

典型痛点：

1. **状态乱飞**：菜单、开始、暂停、结算、失败几个状态靠一堆布尔标志位控制，出现「暂停时敌人仍在走」「结算面板弹两次」。
2. **GC 卡顿**：每发子弹 `instantiate`、命中即 `destroy`，几波下来频繁创建销毁节点，低端机明显掉帧。
3. **多端适配翻车**：手机刘海屏遮挡 UI、横竖屏切换元素错位、小游戏首包超过 4MB 卡在加载页。
4. **AI 协作盲区**：普通 Agent 只能看 `.ts` 脚本，看不到编辑器里的节点层级、组件挂载与控制台报错，改完代码还得人工截图来回确认。

## 二、整体架构设计 & AI Agent 协作分工

```text
┌──────────────── AI Agent (CodeBuddy / Cursor / Claude Desktop) ────────────────┐
        │ stdio / SSE：调用 MCP Tools                        ▲ 返回节点树/日志
        ▼                                                   │
┌────────────── Cocos MCP Server（Node.js 桥接层）───────────────────────────────┐
        │ 本地 HTTP / WebSocket                              ▲
        ▼                                                   │
┌──────────── Cocos Creator 编辑器扩展插件（Editor API）─────────────────────────┐
        │ 读写 .scene / .prefab / 组件 / Console             │
        └──────────────────────┬─────────────────────────────────────────────────┘
                               │ 编辑器运行时
                               ▼
┌────────────────────── 游戏运行时架构 ──────────────────────────┐
│  GameManager(FSM) ── WaveManager ── EnemyManager ── TowerManager │
│        │                │               │              │       │
│        └──────────────► NodePool(子弹/敌人/特效) ◄─────────────┘ │
│        │                                                        │
│        └─► UIManager（设计分辨率 + SafeArea 适配）               │
└─────────────────────────────────────────────────────────────────┘
```

分工边界：

| 环节 | 交给 AI Agent | 由人把关 |
| --- | --- | --- |
| 脚本骨架 / 组件声明 | 生成 `@ccclass`、`@property` 与类型定义 | 审核组件职责与节点引用边界 |
| 对象池 / 工具类样板 | 生成 `NodePool<T>` 通用实现 | **定池容量上限、回收时机、内存上限** |
| 关卡/波次配置表 | 按 JSON Schema 生成与校验 | 定数值平衡与波次节奏 |
| 场景搭建与属性修改 | **通过 MCP 直接建节点、挂组件、改属性** | 审核节点树命名规范与层级 |
| 报错修复 | 读 `get_console_logs` 定位并给补丁 | **确认根因，防止「改症状不改病因」** |
| 适配与打包 | 产出适配/压缩配置草案 | 真机多分辨率验证、首包体积验收 |

## 三、核心实现细节与关键代码

### 3.1 游戏核心状态机（FSM）

用显式状态枚举 + 单一入口 `changeState`，杜绝布尔标志位混乱：

```ts
// scripts/core/GameManager.ts
import { _decorator, Component } from 'cc'
const { ccclass } = _decorator

export enum GameState {
  Menu = 'menu',
  Playing = 'playing',
  Paused = 'paused',
  Victory = 'victory',
  Defeat = 'defeat',
}

@ccclass('GameManager')
export class GameManager extends Component {
  private _state: GameState = GameState.Menu
  get state() { return this._state }

  changeState(next: GameState) {
    if (next === this._state) return
    // 集中处理状态切换的进入/退出副作用，避免散落各处
    this.onExit(this._state)
    this._state = next
    this.onEnter(next)
  }

  private onEnter(state: GameState) {
    switch (state) {
      case GameState.Playing:
        // 仅在此状态推进游戏循环
        this.node.emit('game-loop-enable')
        break
      case GameState.Paused:
        this.node.emit('game-loop-disable')
        break
      case GameState.Victory:
      case GameState.Defeat:
        this.node.emit('game-loop-disable')
        this.node.emit('show-result', state)
        break
    }
  }

  private onExit(state: GameState) {
    // 例如退出 Paused 时恢复输入监听
  }
}
```

所有子系统（敌人移动、塔索敌、碰撞）统一监听 `game-loop-enable / disable`，**暂停即整体停摆**，从根上消除「暂停了还在动」。

### 3.2 对象池：消除高频实例化抖动

```ts
// scripts/core/NodePool.ts
import { instantiate, Node } from 'cc'

export class NodePool {
  private pool: Node[] = []
  constructor(private prefab: Node, private parent: Node, private maxSize = 128) {}

  get(): Node {
    const node = this.pool.pop() ?? instantiate(this.prefab)
    node.parent = this.parent
    node.active = true
    return node
  }

  put(node: Node) {
    if (this.pool.length >= this.maxSize) {
      node.destroy()
      return
    }
    node.active = false
    this.pool.push(node)
  }

  clear() {
    this.pool.forEach((n) => n.destroy())
    this.pool.length = 0
  }
}
```

> 指挥 Agent 时的约束：所有「每帧或每波大量生成」的对象（子弹、敌人、伤害飘字、爆炸特效）必须走 `NodePool`，禁止在 `update` 里直接 `instantiate`；池设上限防止内存无限增长。

### 3.3 多端适配与包体压缩要点

- **设计分辨率**：以 `1280 × 720`（横屏）或 `720 × 1280`（竖屏）为基准，用 `view.setDesignResolutionSize` + `ResolutionPolicy.FIXED_HEIGHT`（或 `FIXED_WIDTH`），UI 根节点挂 `Widget` 对齐四边，关键按钮额外避开 `safeAreaInsets`。
- **包体压缩**：贴图统一走图集（Auto Atlas / TexturePacker）并压缩为 ASTC/ETC2，音频转 mp3/ogg 降码率，脚本开启分包/按需加载，删除未使用资源与冗余 `.meta`（**.meta 必须随资源一起进 Git，不要手动删改**）。

### 3.4 MCP 闭环：让 Agent 看见编辑器

在 Agent 客户端配置 `mcp.json`（配合编辑器扩展插件）：

```json
{
  "mcpServers": {
    "cocos-creator": {
      "command": "node",
      "args": ["/你的路径/cocos-mcp-server/dist/index.js"],
      "env": { "COCOS_EDITOR_PORT": "3000" }
    }
  }
}
```

闭环开发 Prompt 模板（可直接复用）：

```text
1. 调用 get_scene_tree，列出 Canvas 下的节点层级与已挂载组件；
2. 在 Canvas 下创建 HudRoot 节点，挂载 Label 组件，文本 "Score: 0"，字号 32；
3. 我刚更新了 TowerController.ts，请调用 get_console_logs 读取编译/运行报错；
4. 若有报错，先说明根因，再给出最小补丁，不要改动其它节点；
5. 修复后重新读取日志确认清零，并回报节点树变更摘要。
```

这条链路把「改脚本 → 切回编辑器刷新 → 肉眼找报错 → 手动改」压缩成 Agent 自动闭环；**但每轮批量改 `.scene` / `.prefab` 前先 `git commit`**，避免误改层级后难回退。

## 四、典型踩坑排查与性能优化方案

| 现象 | 根因 | 解决 |
| --- | --- | --- |
| 暂停后敌人仍在移动 | 各模块各自判断暂停标志，漏判 | 统一 FSM + `game-loop-disable` 事件，暂停时全局停更 |
| 打几波后越来越卡 | 子弹/特效未回池，节点持续堆积 | 全量走 `NodePool` + 命中即 `put`，池设 `maxSize` 上限 |
| 刘海屏 UI 被遮挡 | 未使用安全区 | 读取 `view.getSafeArea()`，底部操作区按 insets 偏移 |
| 小游戏首包超限 | 大图未压缩、资源全打进主包 | 图集 + ASTC/ETC2 压缩 + 分包加载，删除无用资源 |
| MCP 报「找不到组件」 | 脚本未编译完成或 `.meta` 异常 | 切回编辑器触发脚本编译，确认 `.meta` 完整后再刷新 MCP |
| Agent 误改场景层级 | 批量操作无基线 | 操作前 `git commit`，操作后用 `git diff` 审核 `.scene` 变更 |

性能预算建议：单帧逻辑耗时 < 4ms、同屏活跃节点数控制在数百量级、对象池命中率 > 95%、首包 ≤ 4MB。用 Cocos Profiler 与浏览器 Performance 面板联合验证。

## 五、复刻清单与可扩展方向

1. **建工程**：Cocos Creator 3.x 新建 2D 空项目，初始化 Git 并提交基线。
2. **定状态机**：实现 `GameManager` FSM 与 `game-loop-enable/disable` 事件，人工验证暂停/结算无残留逻辑。
3. **搭对象池**：实现 `NodePool`，把子弹与敌人改为池化生成，用 Profiler 对比 GC 前后帧时。
4. **做最小玩法**：一条路径 + 一种塔 + 一种敌人 + 三波配置表，先跑通「建塔 → 索敌 → 扣血 → 过关」闭环。
5. **接 MCP**：按上文安装编辑器插件、配置 `mcp.json`，验证 `get_scene_tree / get_console_logs` 可用。
6. **闭环迭代**：用 3.4 Prompt 让 Agent 完成 HUD 搭建与报错自修复，每轮 `git diff` 审核后合并。
7. **适配与打包**：多分辨率真机验证 + 图集/音频压缩 + 分包，验收首包体积与帧率。

**可扩展方向**：引入行为树/ecs 架构管理复杂敌人 AI、用 CSV/Excel 导表工具自动生成波次配置、接入对象池监控面板、把 MCP 闭环扩展到自动化冒烟测试（启动场景 → 跑一波 → 读取日志断言无报错）。把「状态机 + 对象池 + MCP 闭环 + 量化性能数据」这套组合讲清楚，足以支撑一个完整可复刻的作品集项目。
