import type { RoundEvent } from '@/types/chat';

/** 將事件編碼為 SSE data frame（伺服器端使用） */
export function sseEncode(event: RoundEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/** 解析 SSE 回應串流並逐事件回呼（瀏覽器端使用） */
export async function readSseStream(response: Response, onEvent: (event: RoundEvent) => void): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('回應沒有內容串流（no response body）。');
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const frame = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const dataLine = frame.split('\n').find((line) => line.startsWith('data:'));
      if (dataLine) {
        try {
          onEvent(JSON.parse(dataLine.slice(5).trim()) as RoundEvent);
        } catch {
          // 不完整的 JSON frame：略過（SSE 以 \n\n 分框，正常情況不會發生）
        }
      }
      boundary = buffer.indexOf('\n\n');
    }
  }
}
