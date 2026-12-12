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
    // 긴 본문(여러 장)은 응답이 오래 걸린다 — 한 번에 5분까지 기다리고, 시간 초과 뒤 같은 요청을 또 오래 기다리지 않게 재시도는 한 번만
    this.client ??= new OpenAI({ apiKey: process.env['OPENAI_API_KEY'], maxRetries: 1, timeout: 300_000 });
    const startedAt = Date.now();

    try {
      const response = await this.client.chat.completions.create({
        // gpt-5 는 2026-12-11 에 OpenAI 가 닫았다(404). 권장 대체 모델이 gpt-6.2-sol.
        model: process.env['HOLY365_QT_MODEL'] || 'gpt-6.2-sol',
        // 해설 · 질문은 깊은 추론보다 본문을 따라가는 글쓰기라 low 로 충분하고 훨씬 빠르다 (기본 medium 은 70절에 3분 넘게 걸렸다)
        reasoning_effort: 'low',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      });
      const choice = response.choices[0];
      if (choice?.finish_reason !== 'stop') this.logger.warn(`holy365 QT generation finished with ${choice?.finish_reason} after ${Date.now() - startedAt}ms`);
      return choice?.message?.content ?? null;
    } catch (error) {
      this.logger.error(`holy365 QT generation failed after ${Date.now() - startedAt}ms: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }
}
