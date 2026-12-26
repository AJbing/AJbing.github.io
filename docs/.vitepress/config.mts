import { execSync } from 'node:child_process'
import { defineConfig } from 'vitepress'

/** 从 git remote origin 推断 GitHub Pages 的 base 路径 */
function resolveBase(): string {
  let remoteUrl = ''
  try {
    remoteUrl = execSync('git remote get-url origin', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    // 本地尚未关联 origin 时，回退到 Actions 提供的 GITHUB_REPOSITORY
    remoteUrl = process.env.GITHUB_REPOSITORY ?? ''
  }

  if (!remoteUrl) return '/'

  // 兼容 https://github.com/owner/repo.git 与 git@github.com:owner/repo.git
  const match = remoteUrl.match(/([^/:]+)\/([^/]+?)(?:\.git)?$/)
  const repoName = match?.[2]?.trim()
  if (!repoName) return '/'

  // 用户主页仓库直接使用根路径，项目仓库使用 /<仓库名>/
  return repoName.endsWith('.github.io') ? '/' : `/${repoName}/`
}

export default defineConfig({
  title: 'Tech Notes',
  description: '个人技术笔记与沉淀',
  lang: 'zh-CN',
  base: resolveBase(),
  lastUpdated: true,
  themeConfig: {
    nav: [
      { text: '首页', link: '/' },
      { text: '前端', link: '/frontend/' },
      { text: '游戏开发', link: '/gamedev/' },
      { text: 'AI 笔记', link: '/ai-notes/' },
      { text: '踩坑记录', link: '/troubleshooting/' },
    ],
    sidebar: [
      {
        text: '前端与可视化',
        items: [
          { text: '概览', link: '/frontend/' },
        ],
      },
      {
        text: '游戏开发',
        items: [
          { text: '概览', link: '/gamedev/' },
          { text: 'Cocos Creator 基础概念与 AI Agent MCP 对接指南', link: '/gamedev/cocos-creator-mcp-agent-guide' },
        ],
      },
      {
        text: 'AI 与工具',
        items: [
          { text: '概览', link: '/ai-notes/' },
        ],
      },
      {
        text: '踩坑记录与排查',
        items: [
          { text: '概览', link: '/troubleshooting/' },
        ],
      },
    ],
    search: { provider: 'local' },
    outline: { level: [2, 3], label: '本页目录' },
  },
})
