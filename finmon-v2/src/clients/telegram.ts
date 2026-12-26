export class TelegramClient {
  constructor(private readonly token: string) {}

  configured(): boolean {
    return Boolean(this.token);
  }

  async sendMessage(chatId: string, text: string, parseMode: "HTML" | "Markdown" = "HTML"): Promise<void> {
    const resp = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: parseMode, disable_web_page_preview: true }),
    });
    if (!resp.ok) {
      const body = await resp.text();
      throw new Error(`Telegram send failed: ${resp.status} ${body}`);
    }
  }

  async setWebhook(url: string, secretToken: string): Promise<void> {
    const resp = await fetch(`https://api.telegram.org/bot${this.token}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, secret_token: secretToken, allowed_updates: ["message"] }),
    });
    if (!resp.ok) throw new Error(`Telegram setWebhook failed: ${resp.status}`);
  }
}