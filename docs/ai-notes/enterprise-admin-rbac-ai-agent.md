---
title: 企业级中后台管理系统：RBAC + 动态路由 + 复杂表格的 AI Agent 工程化落地
date: 2026-12-26
tags: [全栈架构, RBAC, 动态路由, AI Agent, Rules, 单元测试]
summary: 以经典企业级中后台为通用案例，拆解如何用 RULES.md 约束、类型安全代码生成与人工架构把关，让 AI Agent 高效完成 RBAC 权限、动态路由与复杂表格/表单的全流程交付。
---

> **【TL;DR / 核心结论】** 企业级中后台的痛点从来不是「写不出 CRUD」，而是权限模型不一致、动态路由与菜单不同步、复杂表格表单的状态与校验失控，导致需求越改越脆。核心方案是**以 RBAC 权限元数据为单一事实源（Single Source of Truth），由后端下发权限码与菜单树，前端动态注册路由与按钮权限，表格/表单统一走 Schema 驱动**。引入 AI Agent（Cursor / CodeBuddy / Claude Code）后，通过项目级 `RULES.md` 锁定目录边界与代码风格、用可复刻 Prompt 批量生成类型安全的 API/CRUD 模块和单元测试，人只把关**权限边界、架构分层与性能热点**，交付周期可压缩 50% 以上且代码一致性显著提升。

## 一、经典业务场景与技术痛点

企业级中后台（如运营平台、CRM、供应链系统）几乎都有同一套骨架：登录鉴权、组织/角色/用户管理、菜单与按钮级权限、以及大量「查询 + 分页 + 新增/编辑 + 导出」的列表页。用招聘面试的视角，它考察的不是某个 API 会不会调，而是**能否把混乱的业务抽象成可维护的架构**。

典型痛点有三类：

1. **权限双写与越权**：前端菜单靠手写数组、后端接口只校验登录态，结果隐藏了按钮却拦不住直接调接口；或者角色改了权限，前端缓存的路由没同步，出现「能进页面但点啥都 403」。
2. **CRUD 重复劳动引发漂移**：十几个模块各写各的 `axios` 封装、分页参数和错误提示，类型定义靠复制粘贴，接口一改全站报错。
3. **复杂表格/表单状态失控**：多选、跨页选中、动态列、联动校验、草稿保存混在一个几千行的组件里，改一个字段牵一发动全身。

这些痛点恰好是 AI Agent 的用武之地，但**Agent 只会放大你已有的工程约束**：没有边界规范时，它会以更快的速度制造更多不一致。

## 二、整体架构设计 & AI Agent 协作分工

架构上采用「权限元数据单一事实源 + 前后端分层 + Schema 驱动视图」三层模型：

```text
┌─────────────────────────── 登录 / Token ───────────────────────────┐
                                    │
                                    ▼
        ┌─────────────── 后端 RBAC 权限中心（唯一事实源）───────────────┐
        │  用户 ←→ 角色 ←→ 权限码(permission codes) ←→ 菜单/路由元数据    │
        └───────────────────────────┬─────────────────────────────────┘
                    GET /me/permissions (codes + menuTree)
                                    │
                                    ▼
        ┌──────────────── 前端权限与路由注册层 ────────────────┐
        │  permission store ──► filterRoutes(asyncRoutes)     │
        │                        │  router.addRoute(...)      │
        │                        └─► 按钮指令 v-permission     │
        └───────────────────────────┬─────────────────────────┘
                                    │ 路由/按钮授权
                                    ▼
        ┌─────────────── Schema 驱动视图层 ───────────────┐
        │  <ProTable columns={schema} />                  │
        │  <SchemaForm fields={schema} rules={zod} />     │
        │  api/ 类型安全 CRUD 模块 + 单元测试               │
        └─────────────────────────────────────────────────┘
```

**分工边界（这是人机协作的核心）**：

| 环节 | 交给 AI Agent | 由人把关 |
| --- | --- | --- |
| 目录骨架 / 类型定义 | 按 `RULES.md` 生成 `api/`、`stores/`、`views/` | 审核分层边界、依赖方向 |
| 标准 CRUD / API / 单元测试 | 批量生成类型安全模块与 Vitest 用例 | 抽样 Review 异常分支、鉴权头注入 |
| RBAC 权限模型与菜单树 | 生成类型与过滤函数 | **亲自设计权限码命名、接口级鉴权、越权用例** |
| 复杂表格 / 联动表单 | 先出 Schema 草案 | 定 Schema 协议、校验规则、性能方案 |
| 安全与性能调优 | 提供优化建议与基准脚本 | **拍板 JWT 刷新、防越权、虚拟滚动、慢查询** |

一句话原则：**重复性、模式化的代码交给 Agent；涉及安全边界、数据一致性和架构演进的决策必须人拍板。**

## 三、核心实现细节与关键代码

### 3.1 先立规矩：项目级 `RULES.md` / `.cursorrules`

Agent 的产出质量，上限由约束决定。在项目根目录写一份 Rules，把「能做什么、不能做什么」写死：

```md
# 项目工程规则（供 AI Agent 遵循）

## 目录边界
- api/ 仅放请求封装与类型，禁止出现 UI 逻辑。
- stores/ 只管理跨页共享状态，页面局部状态留在组件内。
- views/<module>/ 一个业务模块一个目录，禁止跨模块直接 import。

## 类型与安全
- 所有接口必须有 request/response 的 TypeScript 类型，禁止 any。
- 所有写操作（POST/PUT/DELETE）必须携带 CSRF Token，不拼接 URL 参数做鉴权。
- 权限码统一格式 `<resource>:<action>`，如 order:export。

## 代码风格
- 组件函数式 + Composition API，单文件不超过 300 行。
- 新增接口必须同时产出对应的 Vitest 单元测试（含成功与 403 分支）。
- 表格/表单统一用 Schema 驱动，禁止手写重复列定义。
```

> 复刻要点：把这份 Rules 同时放 `RULES.md` 与 `.cursorrules`（或 `.codebuddy/rules`），保证不同 Agent 读取同一约束；每次 Review 发现 Agent 违规，就把新规则补进这里，形成复利。

### 3.2 权限元数据驱动的动态路由

后端返回权限码与菜单树，前端只做「过滤 + 注册」，不再手写菜单数组：

```ts
// router/permission.ts
import type { RouteRecordRaw } from 'vue-router'

export interface PermMenuItem {
  path: string
  component: string      // 后端给组件名，前端做白名单映射，禁止直接 new Function
  permission: string     // 例如 'order:list'
  children?: PermMenuItem[]
}

// 组件白名单：避免后端或中间人注入任意组件路径
const componentMap: Record<string, () => Promise<unknown>> = {
  OrderList: () => import('@/views/order/OrderList.vue'),
  UserList: () => import('@/views/system/UserList.vue'),
}

export function buildRoutes(
  menu: PermMenuItem[],
  codes: Set<string>,
): RouteRecordRaw[] {
  return menu
    .filter((item) => codes.has(item.permission))
    .map((item) => ({
      path: item.path,
      // 命中白名单才注册，否则跳过
      component: componentMap[item.component],
      meta: { permission: item.permission },
      children: item.children ? buildRoutes(item.children, codes) : undefined,
    }))
    .filter((r) => r.component)
}
```

按钮级权限用一个自定义指令收口：

```ts
// directives/permission.ts
export const vPermission = {
  mounted(el: HTMLElement, binding: { value: string }) {
    const codes = usePermissionStore().codes
    if (!codes.has(binding.value)) el.remove()
  },
}
// 模板：<el-button v-permission="'order:export'">导出</el-button>
```

**关键**：前端隐藏只是体验优化，**真正的越权拦截必须在后端每个接口做 permission 校验**，并把权限码、用户 ID、租户 ID 一起纳入鉴权上下文。

### 3.3 指挥 Agent 批量生成类型安全 CRUD 的 Prompt 模板

```text
角色：资深全栈工程师，严格遵守项目 RULES.md。
任务：为订单模块生成完整的 CRUD 前后端代码。
输入：后端 OpenAPI schema（附后）。
要求：
1. 生成 api/order.ts：完整 request/response 类型 + fetch 封装，禁止 any。
2. 生成 views/order/OrderList.vue：使用 <ProTable> Schema 驱动，列定义抽到 order.schema.ts。
3. 生成 api/order.test.ts：Vitest 覆盖 list/create/remove，且包含 401 与 403 分支。
4. 只输出改动文件清单与关键代码片段，先给方案再写码，等我确认。
```

最后一句「**先给方案再写码**」非常重要：让 Agent 先输出设计，人确认目录与类型边界后再让它落地，可避免一次性生成上千行难以 Review 的代码。

### 3.4 Schema 驱动的表格与表单

把「列定义 / 校验规则」抽成纯数据，视图组件只负责渲染：

```ts
// views/order/order.schema.ts
import { z } from 'zod'

export const orderColumns = [
  { key: 'id', label: '订单号', width: 160, fixed: 'left' },
  { key: 'amount', label: '金额', align: 'right', format: 'currency' },
  { key: 'status', label: '状态', enum: ['pending', 'paid', 'closed'] },
] as const

export const orderFormSchema = z.object({
  customerId: z.string().min(1, '请选择客户'),
  amount: z.number().positive('金额必须大于 0'),
  remark: z.string().max(200).optional(),
})
export type OrderForm = z.infer<typeof orderFormSchema>
```

这样 Agent 只需要产出「数据 Schema」，人只需审查 Schema 的字段与业务校验，复杂 UI 组件本身保持稳定，长期迭代成本大幅下降。

## 四、典型踩坑排查与性能优化方案

| 现象 | 根因 | 解决 |
| --- | --- | --- |
| 刷新页面后动态路由丢失 / 白屏 | 路由只在登录时 `addRoute`，刷新后内存路由清空 | 在路由守卫中检测已注册标志，未注册则重新拉取权限并注册，再用 `next({ ...to, replace: true })` 重进 |
| 按钮隐藏了但接口仍能调通 | 只在前端做权限判断，后端漏校验 | 后端网关 + Service 双层校验 permission code，集成测试补充 403 用例 |
| 表格 5000 行卡顿 | 全量渲染 DOM | 接入虚拟滚动（仅渲染可视区）+ 分页服务端排序，跨页选中用 `rowKey` 集合维护 |
| Agent 生成的 CRUD 类型全 `any` | Rules 未被读取或 Prompt 未给 schema | 在 Rules 顶部声明禁用 `any`，并在 CI 开启 `tsc --noEmit` + ESLint 规则拦截 |

性能上还有两个高频把关点：一是列表接口避免 N+1 查询（关联字段用 JOIN 或批量 `IN` 查询，并在测试环境用 SQL 日志核对查询次数）；二是权限与字典数据做合理的缓存 + 失效策略，别让每个页面都重复请求 `/me/permissions`。

## 五、复刻清单与可扩展方向

按下面顺序，你可以独立复刻出一个可用于作品集的完整 Demo：

1. **搭骨架**：Vite + Vue3/React + TS + 状态库 + 路由 + Tailwind/组件库，提交第一个 commit 作为 Agent 的基线。
2. **写 Rules**：落地 `RULES.md` / `.cursorrules`，明确目录边界、类型与权限码格式。
3. **建权限模型**：设计 `user / role / permission / menu` 四表与权限码规范，后端实现 `/me/permissions` 与接口鉴权中间件。
4. **动态路由**：实现 `buildRoutes` + 按钮指令 + 刷新重注册守卫，人工编写越权测试。
5. **Schema 化视图**：抽象 `<ProTable>` 与 `<SchemaForm>`，把一个模块（如订单）做到 Schema 驱动。
6. **交给 Agent 复制**：用 3.3 的 Prompt 让 Agent 批量生成用户、角色、日志等模块 + 单元测试，逐模块 Review 后合并。
7. **补 CI**：接入 `tsc --noEmit`、ESLint、Vitest、权限回归测试，作为 Agent 产出的自动闸门。

**可扩展方向**：租户级数据隔离（行级权限）、审计日志与操作回放、基于 OpenAPI 的 CRUD 代码生成器与 Agent 联动、以及用 Playwright E2E 测试验证「角色切换 → 菜单变化 → 接口拦截」完整链路。这些正是资深前端/全栈面试里最能体现工程深度的加分项。
