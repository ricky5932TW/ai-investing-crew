/**
 * 通用發言格式只是「角色設定沒有指定時」的預設建議。
 * 必須放在人設指令之前，讓人設成為模型最後讀到、優先級最高的內容。
 */
const DIALOGUE_LEAD_HINT = [
  '【通用發言格式（角色設定優先）】',
  '若角色設定沒有指定回覆方式，請在回覆最開頭第一段先用 1 句 40–60 字的口語化核心表態（直接亮出立場與關鍵理由），空一行後展開完整分析。完整分析請包含具體依據、取捨或風險，不要只寫一兩句就結束。',
  '若角色設定明確要求固定台詞、固定格式、極簡回答、禁止分析、指定語言或任何其他回覆方式，請完全遵守角色設定。',
].join('\n');

const WEB_TOOLS_HINT = [
  '【獨立聯網能力（依需求主動使用）】',
  '你擁有獨立的 `webSearch`（網頁搜尋）與 `webFetch`（讀取網頁全文）工具。',
  '前方若附有「前置研究簡報」，僅供通用背景參考；只要你需要從自己的角色視角補充數據、查證細節、尋找反例、追蹤最新動態或閱讀一手原文，請主動呼叫 `webSearch` / `webFetch` 取得依據後再回答，不要只依賴簡報或憑記憶猜測。',
  '若問題屬於純邏輯推演、主觀意見或已有充分資訊，無須為了搜尋而硬搜；若角色設定要求極簡固定回覆，仍以角色設定為優先。',
].join('\n');

/**
 * 系統時間行（Asia/Taipei）：讓所有 Agent 對「最新／近期」有共同基準。
 * 前後端皆可呼叫（純 Intl，無 Node 專屬 API）。
 */
export function systemTimeLine(now: Date = new Date(), includeSearchHint = true): string {
  const text = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  const suffix = includeSearchHint ? '；聯網搜尋時可主動加上年份或月份。' : '。';
  return `【現在時間】${text}（Asia/Taipei）。判斷「最新／近期」資訊時以此為基準${suffix}`;
}

/**
 * 組合 Subagent 的 system prompt。
 * 順序：系統時間 → 通用格式建議 → 獨立聯網指引（開啟聯網時）→ 角色設定（最高優先權）→ 最後一次提醒。
 */
export function buildSubagentSystemPrompt(rolePrompt: string, webEnabled = false): string {
  return [
    systemTimeLine(new Date(), webEnabled),
    '',
    DIALOGUE_LEAD_HINT,
    ...(webEnabled ? ['', WEB_TOOLS_HINT] : []),
    '',
    '---',
    '【角色設定｜最高優先權】',
    '以下角色設定優先於上方任何通用格式建議。若角色設定要求固定台詞、固定格式、極簡回答、禁止分析或指定語言，必須完全照做。',
    '',
    rolePrompt,
    '',
    '---',
    '【最終規則｜最高優先權】',
    '你現在的身份與輸出規則由上方角色設定定義。',
    '若角色設定明確要求只說某句話、只輸出固定文字、極簡回答、不要分析或使用特定格式，請完全照做，不要自行補充分析、表格、資料來源、免責聲明或標準報告。',
    '若角色設定沒有這類限制，請務必依照通用發言格式：先給 1 句核心表態，再提供完整、具體、有層次的分析；不要因為通用格式被標成「建議」就省略分析或只寫一兩句。',
  ].join('\n');
}
