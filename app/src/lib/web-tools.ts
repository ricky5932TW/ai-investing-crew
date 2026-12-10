import { tool } from 'ai';
import { z } from 'zod';

/**
 * 對話聯網工具（僅伺服器端執行；見 AGENTS.md 禁令 14）。
 * 搜尋鏈（免金鑰、結構化優先）：
 *   1. Bing News RSS（bing.com/news/search?format=rss）— 中英文即時性與相關性最穩
 *   2. Google News RSS（news.google.com/rss/search）— 備援新聞與主題標題/來源
 *   3. DuckDuckGo HTML（html.duckduckgo.com/html/）
 *   4. DuckDuckGo Lite（lite.duckduckgo.com/lite/）
 * 備註：www.bing.com/search?format=rss 會回傳與關鍵字無關的快取結果，已移除。
 */

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const REQUEST_HEADERS = {
  'User-Agent': USER_AGENT,
  'Accept': 'application/rss+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
  'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
} as const;
const SEARCH_TIMEOUT_MS = 10_000;
const FETCH_TIMEOUT_MS = 12_000;
const MAX_RESULTS = 8;

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface WebToolTracker {
  webSearchAttempts: number;
  webSearchSuccesses: number;
  webSearchZeroResults: number;
  webSearchErrors: number;
  webFetchAttempts: number;
  webFetchSuccesses: number;
  webFetchErrors: number;
  queries: string[];
  sources: Array<{ title: string; url: string }>;
  failureReasons: string[];
}

export function createWebToolTracker(): WebToolTracker {
  return {
    webSearchAttempts: 0,
    webSearchSuccesses: 0,
    webSearchZeroResults: 0,
    webSearchErrors: 0,
    webFetchAttempts: 0,
    webFetchSuccesses: 0,
    webFetchErrors: 0,
    queries: [],
    sources: [],
    failureReasons: [],
  };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function stripTags(html: string): string {
  return decodeXmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapBingNewsHref(href: string): string {
  try {
    const parsed = new URL(href);
    if (parsed.hostname.endsWith('bing.com') && parsed.pathname.includes('apiclick.aspx')) {
      const target = parsed.searchParams.get('url');
      if (target && /^https?:\/\//i.test(target)) return target;
    }
    return parsed.toString();
  } catch {
    return href;
  }
}

function unwrapDdgHref(href: string): string {
  let url = href;
  if (url.startsWith('//')) url = `https:${url}`;
  try {
    const parsed = new URL(url);
    const uddg = parsed.searchParams.get('uddg');
    return uddg ?? parsed.toString();
  } catch {
    return url;
  }
}

function attrValue(attrs: string, name: string): string | null {
  const match = attrs.match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i'));
  return match ? decodeXmlEntities(match[1]) : null;
}

function extractXmlTag(item: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = item.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'));
  if (!match) return '';
  const unwrapped = match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  return stripTags(unwrapped);
}

/** 解析 Bing News RSS（含 <News:Source> 與 <pubDate> 與 apiclick 解包）。 */
function parseBingNewsRss(xml: string): SearchResult[] {
  const results: SearchResult[] = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRe.exec(xml)) !== null && results.length < MAX_RESULTS) {
    const item = match[1];
    const title = extractXmlTag(item, 'title');
    const rawLink = extractXmlTag(item, 'link');
    if (!title || !rawLink) continue;
    const url = unwrapBingNewsHref(rawLink);
    const desc = extractXmlTag(item, 'description');
    const source = extractXmlTag(item, 'News:Source');
    const pubDate = extractXmlTag(item, 'pubDate');
    const meta = [source, pubDate].filter(Boolean).join(' · ');
    const snippet = meta ? `[${meta}] ${desc}`.trim() : desc;
    results.push({ title, url, snippet });
  }
  return results;
}

/** 解析 Google News RSS（提取標題、連結、來源與發布時間）。 */
function parseGoogleNewsRss(xml: string): SearchResult[] {
  const results: SearchResult[] = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRe.exec(xml)) !== null && results.length < MAX_RESULTS) {
    const item = match[1];
    const title = extractXmlTag(item, 'title');
    const url = extractXmlTag(item, 'link');
    if (!title || !url) continue;
    const source = extractXmlTag(item, 'source');
    const pubDate = extractXmlTag(item, 'pubDate');
    const desc = extractXmlTag(item, 'description');
    const meta = [source, pubDate].filter(Boolean).join(' · ');
    const snippet = meta ? `[${meta}] ${desc}`.trim() : desc;
    results.push({ title, url, snippet });
  }
  return results;
}

/** 依單一結果區塊解析 DuckDuckGo HTML，避免連結與摘要錯位。 */
function parseDdgHtml(html: string): SearchResult[] {
  const results: SearchResult[] = [];
  const blocks = html.split(/<div\b[^>]*class=["'][^"']*result\b[^"']*["'][^>]*>/i).slice(1);
  for (const block of blocks) {
    if (results.length >= MAX_RESULTS) break;
    const linkMatch = block.match(/<a\b([^>]*result__a[^>]*)>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const href = attrValue(linkMatch[1], 'href');
    if (!href) continue;
    const title = stripTags(linkMatch[2]);
    if (!title) continue;
    const snippetMatch = block.match(/<(?:a|div|span)\b[^>]*class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|span)>/i);
    const snippet = snippetMatch ? stripTags(snippetMatch[1]) : '';
    results.push({ title, url: unwrapDdgHref(href), snippet });
  }
  return results;
}

/** 解析 lite.duckduckgo.com：從每個 result-link 出發在同區段找 result-snippet。 */
function parseDdgLite(html: string): SearchResult[] {
  const results: SearchResult[] = [];
  const linkRe = /<a\b([^>]*result-link[^>]*)>([\s\S]*?)<\/a>/gi;
  const matches = [...html.matchAll(linkRe)];
  for (let i = 0; i < matches.length && results.length < MAX_RESULTS; i += 1) {
    const match = matches[i];
    const href = attrValue(match[1], 'href');
    if (!href) continue;
    const title = stripTags(match[2]);
    if (!title) continue;
    const start = (match.index ?? 0) + match[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? html.length) : html.length;
    const segment = html.slice(start, end);
    const snippetMatch = segment.match(/<td\b[^>]*class=["'][^"']*result-snippet[^"']*["'][^>]*>([\s\S]*?)<\/td>/i);
    const snippet = snippetMatch ? stripTags(snippetMatch[1]) : '';
    results.push({ title, url: unwrapDdgHref(href), snippet });
  }
  return results;
}

const BOT_BLOCK_RE = /anomaly-modal|challenge-form|Unfortunately, bots use DuckDuckGo|g-recaptcha|cf-challenge/i;

async function fetchSearchEndpoint(url: string, label: string): Promise<string> {
  const res = await fetch(url, {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
  });
  if (res.status === 202 || res.status === 403 || res.status === 429) {
    throw new Error(`${label} 拒絕自動存取或限流（HTTP ${res.status}）`);
  }
  if (!res.ok) {
    throw new Error(`${label} 回應 HTTP ${res.status}`);
  }
  const text = await res.text();
  if (BOT_BLOCK_RE.test(text)) {
    throw new Error(`${label} 觸發反爬蟲驗證`);
  }
  return text;
}

function hasCjk(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

/** 判斷網址是否適合用 fetchPageText 抓取全文（排除 Google News JS 轉址頁與 PDF）。 */
export function isFetchableArticleUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    if (parsed.hostname === 'news.google.com' && parsed.pathname.includes('/rss/articles/')) return false;
    if (/\.pdf($|\?)/i.test(parsed.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * 搜尋供應商鏈：Bing News RSS → Google News RSS → DDG HTML → DDG Lite。
 * 任一端點有結果即回傳；全部皆為 0 筆回傳空陣列；端點發生 HTTP/驗證錯誤且全無結果時擲出最後錯誤。
 */
export async function searchWeb(query: string): Promise<SearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const encoded = encodeURIComponent(trimmed);
  const cjk = hasCjk(trimmed);

  const endpoints = [
    {
      label: 'Bing News RSS',
      url: cjk
        ? `https://www.bing.com/news/search?q=${encoded}&format=rss&mkt=zh-TW`
        : `https://www.bing.com/news/search?q=${encoded}&format=rss&mkt=en-US`,
      parse: parseBingNewsRss,
    },
    {
      label: 'Google News RSS',
      url: cjk
        ? `https://news.google.com/rss/search?q=${encoded}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant`
        : `https://news.google.com/rss/search?q=${encoded}&hl=en-US&gl=US&ceid=US:en`,
      parse: parseGoogleNewsRss,
    },
    {
      label: 'DuckDuckGo HTML',
      url: `https://html.duckduckgo.com/html/?q=${encoded}`,
      parse: parseDdgHtml,
    },
    {
      label: 'DuckDuckGo Lite',
      url: `https://lite.duckduckgo.com/lite/?q=${encoded}`,
      parse: parseDdgLite,
    },
  ] as const;

  let lastError: unknown = null;
  for (const endpoint of endpoints) {
    try {
      const body = await fetchSearchEndpoint(endpoint.url, endpoint.label);
      const results = endpoint.parse(body);
      if (results.length > 0) return results;
    } catch (err) {
      lastError = err;
    }
  }
  if (lastError) throw lastError instanceof Error ? lastError : new Error(String(lastError));
  return [];
}

export async function fetchPageText(rawUrl: string): Promise<string> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error(`無效的網址：${rawUrl}`);
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error('僅支援 http/https 網址。');
  }
  if (parsedUrl.hostname === 'news.google.com' && parsedUrl.pathname.includes('/rss/articles/')) {
    throw new Error('Google News 轉址連結需瀏覽器 JS 解析，請改讀其他直接新聞來源。');
  }

  const res = await fetch(parsedUrl, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`網頁回應 HTTP ${res.status}`);
  const contentType = res.headers.get('content-type') ?? '';
  if (!/text\/html|text\/plain|application\/xhtml/i.test(contentType)) {
    throw new Error(`不支援的內容類型：${contentType.split(';')[0] || '未知'}`);
  }
  const html = await res.text();
  return stripTags(html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' '));
}

export function createWebTools(tracker?: WebToolTracker) {
  return {
    webSearch: tool({
      description:
        '搜尋網路以取得即時新聞或外部資訊。回傳最多 8 筆（標題、網址、摘要）；需要完整內容時再用 webFetch 讀取網頁。失敗時請換關鍵字重試，不要放棄搜尋。',
      inputSchema: z.object({ query: z.string().min(1).describe('搜尋關鍵字，建議簡短名詞＋年份，可用中文或英文') }),
      execute: async ({ query }) => {
        if (tracker) {
          tracker.webSearchAttempts += 1;
          if (!tracker.queries.includes(query)) tracker.queries.push(query);
        }
        try {
          const results = await searchWeb(query);
          if (results.length === 0) {
            if (tracker) {
              tracker.webSearchZeroResults += 1;
              tracker.failureReasons.push(`關鍵字「${query}」回傳 0 筆`);
            }
            return '（沒有找到相關結果。請換更精準簡短的關鍵字再試：加入公司名、股票代號、英文名稱或年份。）';
          }
          if (tracker) {
            tracker.webSearchSuccesses += 1;
            for (const item of results.slice(0, 4)) {
              if (tracker.sources.length < 8 && !tracker.sources.some((s) => s.url === item.url)) {
                tracker.sources.push({ title: item.title, url: item.url });
              }
            }
          }
          return results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`).join('\n');
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (tracker) {
            tracker.webSearchErrors += 1;
            tracker.failureReasons.push(`${query}: ${message}`);
          }
          return `搜尋服務暫時無法使用（${message}）。請稍後用不同關鍵字再試一次；若連續失敗，請在簡報中明確標註「聯網搜尋失敗」，不得改用記憶編造資料。`;
        }
      },
    }),
    webFetch: tool({
      description:
        '讀取指定網址的網頁純文字內容。僅支援 http/https。失敗時請改用其他來源。',
      inputSchema: z.object({ url: z.string().describe('要讀取的完整網址（http/https）') }),
      execute: async ({ url }) => {
        if (tracker) tracker.webFetchAttempts += 1;
        try {
          const text = await fetchPageText(url);
          if (tracker) tracker.webFetchSuccesses += 1;
          return text;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (tracker) {
            tracker.webFetchErrors += 1;
            tracker.failureReasons.push(`讀取網頁失敗: ${message}`);
          }
          return `網頁讀取失敗（${message}）。請改用搜尋結果中的其他來源，或略過此網址繼續。`;
        }
      },
    }),
  };
}
