---
title: Cocos Creator 基础概念与 AI Agent MCP 对接指南
date: 2026-12-25
tags: [Cocos Creator, MCP, AI Agent, 游戏开发]
summary: 快速梳理 Cocos Creator 核心架构概念，并介绍如何通过 MCP（Model Context Protocol）让 AI Agent 直接操作编辑器与辅助开发。
---

# Cocos Creator 基础概念与 AI Agent MCP 对接指南

## 一、Cocos Creator 核心概念速览

Cocos Creator 是一款以**数据驱动、组件化**为核心的跨平台游戏引擎，特别适合开发 2D/3D 轻中度游戏以及微信/抖音小游戏。

### 1. 节点（Node）与场景（Scene）
* **Scene（场景）**：游戏运行的基本单元（如登录页、主界面、战斗关），本质上是一棵**节点树**。
* **Node（节点）**：场景中所有可见或不可见对象的容器，自带位置（Position）、旋转（Rotation）、缩放（Scale）等基础变换属性。节点本身没有具体功能，它像一个空壳，功能全靠挂载的**组件**赋予。

### 2. 组件（Component）与生命周期
Cocos 遵循“**组合优于继承**”的设计模式，逻辑脚本和渲染器都是挂载在节点上的组件。常用内置组件包括 `Sprite`（图片）、`Label`（文本）、`RigidBody2D`（刚体）等。

自定义 TypeScript 组件脚本的典型生命周期如下：

```ts
import { _decorator, Component } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('PlayerController')
export class PlayerController extends Component {
    @property
    speed: number = 200;

    // 节点首次激活时调用（早于 start）
    onLoad() {}

    // 第一次 update 之前调用，适合做跨节点初始化
    start() {}

    // 每帧调用，dt 为两帧之间的时间间隔（秒）
    update(dt: number) {}

    // 节点销毁时调用，适合清理事件监听
    onDestroy() {}
}
```

### 3. 预制体（Prefab）与资源管理
* **Prefab（预制体）**：可以将做好的节点树（如子弹、怪物、弹窗）保存为可复用的模板，运行时通过 `instantiate(prefab)` 动态生成，修改模板可批量同步实例。
* **Asset（资源）**：贴图、音频、场景、脚本等都存放在 `assets/` 目录下，每个资源对应一个 `.meta` 文件记录唯一 `UUID`（**不要手动删除或乱改 `.meta` 文件**，否则会导致场景引用丢失）。

---

## 二、什么是 MCP，为什么要用它对接 Cocos？

**MCP（Model Context Protocol，模型上下文协议）** 可以理解为 AI 时代的“USB-C 接口”。

在没有 MCP 之前，让 AI（如 Cursor、CodeBuddy 等 Agent）帮你做 Cocos 开发，它只能看到你的 `.ts` 代码文件，**看不到编辑器里的节点树、组件属性和控制台报错**，往往需要你手动截图或来回复制粘贴。

通过搭建一个 **Cocos MCP Server**，AI Agent 可以获得直接与编辑器对话的能力：
1. **读取上下文**：直接查看当前场景有哪些节点、每个节点挂了什么组件、控制台报了什么错。
2. **执行操作**：自动创建节点、挂载脚本、修改属性、触发构建或预览。
3. **闭环调试**：写完脚本 → 刷新编辑器 → 读取报错日志 → 自动修复，形成完整的开发闭环。

---

## 三、如何与 Agent 进行 MCP 对接

对接的核心架构通常分为两层：**Cocos 编辑器插件（本地 HTTP/WebSocket 服务）** + **MCP Server 桥接层（供 Agent 调用）**。

### 1. 整体架构流

```text
AI Agent (CodeBuddy / Cursor / Claude Desktop)
        │  (通过 stdio 或 SSE 协议调用 MCP Tools)
        ▼
Cocos MCP Server (Node.js / Python 桥接进程)
        │  (通过本地 HTTP / WebSocket 转发指令)
        ▼
Cocos Creator 编辑器扩展插件 (调用 Editor API 操作场景与资源)
```

### 2. 对接步骤

#### 第一步：在 Cocos 项目中安装/启用 MCP 扩展插件
1. 在 Cocos Creator 项目的 `extensions/` 目录下放入对应的 MCP 编辑器插件（也可以使用社区开源的 Cocos MCP 插件）。
2. 打开 Cocos Creator → 顶部菜单 **扩展 → 扩展管理器**，确认插件已启用并正常启动本地服务（常见监听端口如 `3000` 或 `3001`）。

#### 第二步：在 Agent 客户端中配置 `mcp.json`
在支持 MCP 的 Agent 工具（如 CodeBuddy、Cursor 或其他 IDE）的 MCP 配置文件中添加服务项。典型配置如下（以 `stdio` 启动本地 Node.js MCP Server 为例）：

```json
{
  "mcpServers": {
    "cocos-creator": {
      "command": "node",
      "args": ["/你的路径/cocos-mcp-server/dist/index.js"],
      "env": {
        "COCOS_EDITOR_PORT": "3000"
      }
    }
  }
}
```

#### 第三步：验证工具连通性
重启 Agent 客户端或刷新 MCP 列表，检查是否成功加载了类似以下工具：
* `get_scene_tree`：获取当前打开场景的节点层级
* `create_node`：在指定父节点下创建新节点
* `attach_component`：给节点挂载内置或自定义脚本组件
* `get_console_logs`：读取编辑器控制台的警告与报错

### 3. 实用提示词示例
连通后，你可以直接用自然语言指挥 Agent 完成原本繁琐的编辑器点击操作：

> “帮我检查当前场景的节点树，在 `Canvas` 下新建一个名为 `HudRoot` 的空节点，并在它下面挂载一个 `Label` 组件，文本设为 `Score: 0`。”

---

## 四、常见问题与避坑

* **修改代码后 MCP 报错找不到组件**：确保 Cocos Creator 已完成脚本编译（切换回编辑器窗口触发刷新），且 `.meta` 文件正常生成。
* **端口冲突**：如果 `3000` 端口被其他本地前端项目占用，记得在插件设置和 `mcp.json` 的环境变量中同步修改端口号。
* **做好 Git 备份**：在让 Agent 批量操作场景（`.scene` / `.prefab`）前，先做一次 `git commit`，避免 AI 误改层级导致难以回退。
