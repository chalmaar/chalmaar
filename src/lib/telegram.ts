/**
 * ════════════════════════════════════════════════════════════════════════════
 *  src/lib/telegram.ts — notification-only Telegram Bot API client.
 *
 *  ENV VARS:
 *    TELEGRAM_BOT_TOKEN
 *    TELEGRAM_ADMIN_CHAT_ID
 * ════════════════════════════════════════════════════════════════════════════
 */

export function getTelegramConfig() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID?.trim()
  return { token, adminChatId }
}

export class TelegramNotConfiguredError extends Error {
  code = 'TELEGRAM_NOT_CONFIGURED' as const
  constructor() {
    super(
      'Telegram bot not configured. Set TELEGRAM_BOT_TOKEN and ' +
        'TELEGRAM_ADMIN_CHAT_ID in .env.'
    )
  }
}

function requireToken(): string {
  const { token } = getTelegramConfig()
  if (!token) throw new TelegramNotConfiguredError()
  return token
}

function apiUrl(method: string): string {
  return `https://api.telegram.org/bot${requireToken()}/${method}`
}

async function tgPost<T = unknown>(
  method: string,
  payload: Record<string, unknown>,
  formData?: FormData
): Promise<T> {
  const maxRetries = 3
  let lastError: Error | null = null

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 15000)

      const res = formData
        ? await fetch(apiUrl(method), { method: 'POST', body: formData, signal: controller.signal })
        : await fetch(apiUrl(method), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal,
          })

      clearTimeout(timeout)

      if (!res.ok) {
        const text = await res.text().catch(() => '')
        throw new Error(`Telegram ${method} HTTP ${res.status}: ${text.slice(0, 300)}`)
      }
      const data = (await res.json()) as { ok: boolean; description?: string; result?: T }
      if (!data.ok) {
        throw new Error(`Telegram ${method} API error: ${data.description || 'unknown'}`)
      }
      return data.result as T
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
      if (attempt < maxRetries) {
        const delay = 2000 * attempt
        console.error(`[tgPost] ${method} attempt ${attempt}/${maxRetries} failed (${lastError.message}), retrying in ${delay}ms...`)
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
    }
  }

  throw lastError || new Error(`Telegram ${method} failed after ${maxRetries} retries`)
}

export async function sendMessage(
  chatId: string | number,
  text: string
): Promise<{ message_id: number }> {
  return tgPost<{ message_id: number }>('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  })
}

export async function sendPhoto(
  chatId: string | number,
  photo: Buffer,
  caption: string
): Promise<{ message_id: number }> {
  const fd = new FormData()
  fd.append('chat_id', String(chatId))
  fd.append('photo', new Blob([new Uint8Array(photo)], { type: 'image/jpeg' }), 'pass.jpg')
  fd.append('caption', caption)
  fd.append('parse_mode', 'HTML')
  return tgPost<{ message_id: number }>('sendPhoto', {}, fd)
}
