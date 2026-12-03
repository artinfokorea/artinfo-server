import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';

/** GPT 호출 — 시스템 · 사용자 프롬프트를 보내고 JSON 문자열을 받는다. 키가 없으면 null 을 돌려준다(호출하지 않음) */
@Injectable()
export class Holy365QtGenerator {
  private readonly logger = new Logger(Holy365QtGenerator.name);
  private client: OpenAI | null = null;

  isConfigured(): boolean {
    return !!process.env['OPENAI_API_KEY'];
  }

  async complete(system: string, user: string): Promise<string | null> {
    if (!this.isConfigured()) return null;
    this.client ??= new OpenAI({ apiKey: process.env['OPENAI_API_KEY'], maxRetries: 2, timeout: 120_000 });

    try {
      const response = await this.client.chat.completions.create({
        model: process.env['HOLY365_QT_MODEL'] || 'gpt-5',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      });
      return response.choices[0]?.message?.content ?? null;
    } catch (error) {
      this.logger.error(`holy365 QT generation failed: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }
}
