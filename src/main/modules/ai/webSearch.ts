import type { WebSearchResult, WebSearchSource } from '@shared/types/ai'

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim()
}

function tag(item: string, name: string): string {
  const match = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'i').exec(item)
  return match ? decodeXml(match[1]) : ''
}

const NOISE = /日历|黄历|历史上的今天|今天这?首歌|汉语|词典|字典|歌词|星座|运势|万年历|节日查询/
const STOP = /今天|今日|发生|什么|啥了|啥|又有|有新闻|新闻吗|最近|最新|有什么|一下|吗|了|的|呢|请|帮我|查询|搜索|消息/g
const NEWS_WORDS = /新闻|事件|热点|发生|头条|资讯|动态|消息/
const TECH_WORDS = /科技|技术|AI|人工智能|芯片|手机|软件|数码/

function nowDate(): string {
  const now = new Date()
  return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`
}

function cleanQuery(query: string): string {
  return query.replace(STOP, ' ').replace(/\s+/g, ' ').trim()
}

function parseDate(value: string): string | null {
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}

/** 根据意图生成真实搜索词，避免把“今天”直接当成搜索关键词。 */
export function planSearch(raw: string): { intent: string; query: string; keywords: string[] } {
  const text = raw.trim()
  const hasNews = NEWS_WORDS.test(text)
  const hasTech = TECH_WORDS.test(text)
  const hasToday = /今天|今日|当天/.test(text)
  const asksVersion = /版本|更新|发布|release|version/i.test(text)

  if (hasToday && (hasNews || /发生|啥了/.test(text))) {
    return {
      intent: 'today-news',
      query: `${nowDate()} 最新新闻 重要事件 热点`,
      keywords: []
    }
  }
  if (hasNews && hasTech) {
    return {
      intent: 'tech-news',
      query: `${nowDate()} 科技新闻 最新 动态`,
      keywords: ['科技', 'AI', '人工智能', '芯片', '发布', '更新', '技术']
    }
  }
  if (hasNews) {
    return {
      intent: 'news',
      query: `${cleanQuery(text)} ${nowDate()} 最新新闻`,
      keywords: cleanQuery(text).split(' ').filter((item) => item.length >= 2)
    }
  }
  if (asksVersion) {
    return {
      intent: 'version',
      query: `${cleanQuery(text)} 最新版本 官方发布`,
      keywords: cleanQuery(text).split(' ').filter((item) => item.length >= 2)
    }
  }
  const cleaned = cleanQuery(text)
  return {
    intent: 'specific',
    query: cleaned || text,
    keywords: cleaned.split(' ').filter((item) => item.length >= 2)
  }
}

function isRelevant(source: WebSearchSource, plan: { intent: string; keywords: string[] }): boolean {
  const haystack = `${source.title} ${source.snippet}`.toLowerCase()
  if (NOISE.test(haystack)) return false
  if (plan.intent === 'today-news' || plan.intent === 'news' || plan.intent === 'tech-news') {
    const newsLike = /新闻|央视|新华|人民网|中新|澎湃|财新|第一财经|科技|日报|晚报|时报|官方|发布|事件|报道|观察|36氪|虎嗅|IT之家|新浪|网易|腾讯/.test(
      haystack
    )
    if (!newsLike) return false
    if (plan.keywords.length > 0) {
      return plan.keywords.some((word) => haystack.includes(word.toLowerCase()))
    }
    return true
  }
  if (plan.keywords.length === 0) return true
  return plan.keywords.some((word) => haystack.includes(word.toLowerCase()))
}

async function fetchRssItems(url: string): Promise<WebSearchSource[]> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
  })
  if (!response.ok) throw new Error(`搜索服务返回 HTTP ${response.status}`)
  const xml = await response.text()
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? []
  const sources: WebSearchSource[] = []
  for (const item of items) {
    const title = tag(item, 'title')
    const link = tag(item, 'link')
    const snippet = tag(item, 'description')
    if (!title || !/^https?:\/\//i.test(link)) continue
    sources.push({ title, url: link, snippet, publishedAt: parseDate(tag(item, 'pubDate')) })
  }
  return sources
}

const NEWS_FEEDS = [
  'https://www.chinanews.com.cn/rss/scroll-news.xml',
  'https://rss.sina.com.cn/news/china/focus15.xml'
]
const TECH_FEED = 'https://www.36kr.com/feed'

/** 通过真实 RSS 搜索源执行联网检索；按意图选择新闻/科技/通用源，过滤无关结果。 */
export async function searchWeb(raw: unknown): Promise<WebSearchResult> {
  const input = typeof raw === 'string' ? raw.trim().slice(0, 300) : ''
  const searchedAt = new Date().toISOString()
  if (!input) {
    return {
      query: input,
      effectiveQuery: '',
      intent: 'empty',
      sources: [],
      error: '搜索内容为空',
      searchedAt
    }
  }

  const plan = planSearch(input)
  try {
    let collected: WebSearchSource[] = []
    if (plan.intent === 'today-news' || plan.intent === 'news' || plan.intent === 'tech-news') {
      const feeds = plan.intent === 'tech-news' ? [TECH_FEED, ...NEWS_FEEDS] : NEWS_FEEDS
      for (const feed of feeds) {
        try {
          const items = await fetchRssItems(feed)
          collected.push(...items.filter((source) => !NOISE.test(`${source.title} ${source.snippet}`)))
        } catch {
          // 单个新闻源失败时尝试下一个可靠源。
        }
        if (collected.length >= 8) break
      }
      if (plan.keywords.length > 0) {
        const filtered = collected.filter((source) =>
          plan.keywords.some((word) => `${source.title} ${source.snippet}`.toLowerCase().includes(word.toLowerCase()))
        )
        if (filtered.length > 0) collected = filtered
      }
      collected.sort((left, right) => (right.publishedAt ?? '').localeCompare(left.publishedAt ?? ''))
    } else {
      const url = `https://www.bing.com/search?q=${encodeURIComponent(plan.query)}&format=rss&setlang=zh-Hans&cc=cn`
      const items = await fetchRssItems(url)
      collected = items.filter((source) => isRelevant(source, plan))
    }

    const sources = collected.slice(0, 5)
    if (sources.length === 0) {
      return {
        query: input,
        effectiveQuery: plan.query,
        intent: plan.intent,
        sources: [],
        error: '没有找到足够可靠的相关结果，请换一种更具体的问法',
        searchedAt
      }
    }
    return {
      query: input,
      effectiveQuery: plan.query,
      intent: plan.intent,
      sources,
      error: null,
      searchedAt
    }
  } catch (cause) {
    return {
      query: input,
      effectiveQuery: plan.query,
      intent: plan.intent,
      sources: [],
      error: `联网搜索失败：${cause instanceof Error ? cause.message : String(cause)}`,
      searchedAt
    }
  }
}
