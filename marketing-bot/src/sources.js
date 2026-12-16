import { XMLParser } from 'fast-xml-parser'

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: true, htmlEntities: true })

const text = (v) => String((v && typeof v === 'object' ? v['#text'] : v) ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
const list = (v) => (Array.isArray(v) ? v : v ? [v] : [])

export function parseFeed(xml) {
  const doc = parser.parse(xml)
  if (doc.rss?.channel) {
    const ch = doc.rss.channel
    return list(ch.item).map((i) => ({
      source: text(ch.title), title: text(i.title), url: text(i.link),
      summary: text(i.description).slice(0, 300), date: new Date(text(i.pubDate)),
    }))
  }
  return list(doc.feed?.entry).map((e) => {
    const links = list(e.link)
    return {
      source: text(doc.feed.title), title: text(e.title),
      url: (links.find((l) => !l['@rel'] || l['@rel'] === 'alternate') || links[0])?.['@href'] || '',
      summary: text(e.summary).slice(0, 300), date: new Date(text(e.published || e.updated)),
    }
  })
}

// 최근 기사만 모은다. 피드 하나가 죽어도 나머지로 진행한다.
export async function collectHeadlines(feeds, { hours = 72, perFeed = 12, fetchFn = fetch, now = Date.now() } = {}) {
  const results = await Promise.allSettled(feeds.map(async (url) => {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; FeedReader/1.0)' } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return parseFeed(await res.text())
      .filter((i) => i.title && /^https?:\/\//.test(i.url) && now - i.date.getTime() < hours * 3600_000)
      .slice(0, perFeed)
  }))
  results.forEach((r, i) => r.status === 'rejected' && console.warn(`피드 수집 실패 ${feeds[i]}: ${r.reason.message}`))
  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
}
