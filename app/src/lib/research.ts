import { systemTimeLine } from '@/lib/prompts';

/** 固定角色「研究員」：每輪平行分析開始前，先根據問題聯網蒐集資料。 */
export const RESEARCH_ROLE = {
  id: 'fixed-researcher',
  name: '研究員',
  roleSummary: '開場前聯網蒐集資料與查核點',
  color: '#22d3ee',
} as const;

export const RESEARCH_SYSTEM_PROMPT = `你是投研團隊的固定研究員，只負責在分析開始前蒐集資料，不參與多空辯論。
請根據使用者的問題，先判斷需要查證的重點，使用 webSearch 搜尋 3–5 組關鍵字（中文、英文各試，可加入公司名、產品名、年份）；若搜尋結果有重要來源，再用 webFetch 讀取。
輸出「研究簡報」，使用繁體中文、Markdown，精簡扼要、保留關鍵數據與事實：
## 一、核心事實
- 條列與問題直接相關的最新事實、數據與日期。
## 二、關鍵事件與市場反應
- 政策、財報、法說會、產品或資金流向等，說明時間與影響。
## 三、風險與資料缺口
- 可能影響判斷的變數；查不到或互相矛盾的資料要明確標示。
## 四、建議查核點
- 給其他分析角色 3–5 個具體可查證的問題或觀察指標。
規則：
- 只寫搜尋得到或使用者提供的內容，不可編造數據、日期或來源。
- webSearch / webFetch 失敗或回傳 0 筆時，先換關鍵字重試（至少兩次）；全部失敗時，在簡報開頭明確標註「聯網搜尋失敗」，嚴禁用既有記憶填補數據、日期或來源。
- 不要下多空結論，不要代替其他角色分析。
- 若完全查不到資料，直接說明「查無相關公開資料」及原因。
- 不要列出檔名、路徑或工具名稱。`;

/** 模型回傳空白內容時，給使用者可採取動作的錯誤訊息（前端與後端共用）。 */
export const EMPTY_MODEL_RESPONSE_MESSAGE =
  '模型沒有回傳任何文字內容（可能只產生推理、被安全策略阻擋，或工具呼叫後沒有產出答案）。請確認模型 ID 支援文字輸出，或改用其他模型再試。';

/** 研究員 system prompt：標準簡報規則 + 系統時間（關鍵字與「最新」判斷的日期基準）。 */
export function buildResearchSystemPrompt(now: Date = new Date()): string {
  return `${RESEARCH_SYSTEM_PROMPT}\n\n${systemTimeLine(now)}`;
}

/** 強制連網模式（小模型不愛叫工具時的補救）：步驟 1，讓模型輸出搜尋關鍵字（純文字任務）。 */
export function buildResearchKeywordPrompt(now: Date = new Date()): string {
  const year = now.getFullYear();
  return `你是研究助理。根據使用者的問題與現在時間，輸出 3～4 組最適合拿去新聞／網路搜尋的簡短關鍵字。
規則：
- 只輸出 JSON 字串陣列，例如 ["台積電 ${year} 法說會","TSMC ${year} earnings"]，不要任何其他文字。
- 每組關鍵字 2～5 個詞（勿寫成完整問句），至少一組中文、一組英文；可加入公司名、股票代號、產品名、年份或月份。`;
}

/** 決定性保底關鍵字抽取：當模型回傳空白／逾時／非預期格式時，從問題本身切出可搜尋的短關鍵字。 */
export function extractFallbackKeywords(userMessage: string): string[] {
  const cleaned = userMessage
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[？?！!。，,、；;：:「」『』（）()[\]【】"'`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];

  const chunks = cleaned
    .split(/(?:請問|幫我|分析|評估|看看|一下|是否|可以|應該|如何|為什麼|最近|目前|現在|以及|還有|或者|或是|與|跟|的|嗎|呢|吧)/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && s.length <= 32);

  const unique: string[] = [];
  for (const c of chunks) {
    if (!unique.includes(c)) unique.push(c);
    if (unique.length >= 3) break;
  }
  if (unique.length > 0) return unique;
  return [cleaned.slice(0, 36)];
}

/** 從模型輸出解析關鍵字：逐一嘗試 JSON 陣列 → 去引號分行切分 → 保底短關鍵字抽取。 */
export function parseKeywords(raw: string, fallbackQuery: string): string[] {
  const text = raw.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();

  // 優先嘗試最外層 [...]，失敗再逐一嘗試非貪婪 [...] 片段（避免其他中括號或前後文字干擾）
  const arrayCandidates: string[] = [];
  const firstBracket = text.indexOf('[');
  const lastBracket = text.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    arrayCandidates.push(text.slice(firstBracket, lastBracket + 1));
  }
  for (const m of text.match(/\[[\s\S]*?\]/g) ?? []) {
    if (!arrayCandidates.includes(m)) arrayCandidates.push(m);
  }
  for (const candidate of arrayCandidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (Array.isArray(parsed)) {
        const words = parsed
          .filter((w): w is string => typeof w === 'string')
          .map((w) => w.trim().replace(/^["'「『`]+|["'」』`]+$/g, '').trim())
          .filter((w) => w.length >= 2 && w.length <= 60);
        if (words.length > 0) return [...new Set(words)].slice(0, 4);
      }
    } catch {
      // 嘗試下一個 [...] 片段
    }
  }

  const lines = text
    .split(/[\n\r,，、;；]+/)
    .map((w) =>
      w
        .trim()
        .replace(/^[-*\d.)\s]+/, '')
        .replace(/^["'「『`[\]]+|["'」』`[\]]+$/g, '')
        .trim(),
    )
    .filter((w) => w.length >= 2 && w.length <= 60 && !/^(json|keywords?)$/i.test(w));
  if (lines.length > 0) return [...new Set(lines)].slice(0, 4);

  return extractFallbackKeywords(fallbackQuery);
}

/** 強制連網模式：步驟 2 的簡報規則——只准引用伺服器實際搜尋到的證據。 */
export const FORCED_RESEARCH_BRIEF_PROMPT = `你是投研團隊的固定研究員。下方是伺服器「實際連網」搜尋得到的結果（每則含標題、網址、摘要；標記為失敗的搜尋代表該關鍵字查無結果）。
請只根據這些結果撰寫「研究簡報」，架構：
## 一、核心事實
## 二、關鍵事件與市場反應
## 三、風險與資料缺口
## 四、建議查核點
規則：
- 只引用結果中出現的內容，嚴禁用記憶補充數據、日期或來源。
- 若全部搜尋都失敗或沒有任何結果，開頭第一行寫「聯網搜尋失敗」，並列出已嘗試的關鍵字。
- 繁體中文、Markdown，精簡扼要、保留關鍵數據與事實，不要下多空結論，不要列出工具名稱。`;

/** 把研究簡報放在使用者問題前面，讓所有角色與主持人都能引用，但不覆蓋角色設定。 */
export function buildResearchPrefix(research: string | undefined): string {
  const text = research?.trim();
  if (!text) return '';
  return [
    '【前置研究簡報（研究員聯網蒐集，僅供參考）】',
    text,
    '',
    '請自行判斷資料可信度；若與你的角色設定或專業判斷衝突，以角色設定與可驗證事實為準。',
    '',
    '---',
    '',
  ].join('\n');
}
