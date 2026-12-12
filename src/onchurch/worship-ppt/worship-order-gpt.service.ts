import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';
import { normalizeWorshipOrder, WORSHIP_ORDER_PROMPT, WorshipOrderExtraction } from '@/onchurch/worship-ppt/worship-order';

// gpt-5 는 2026-12-11 에 OpenAI 가 닫았다(404). 권장 대체 모델이 gpt-6.2-sol.
const WORSHIP_ORDER_MODEL = process.env['WORSHIP_ORDER_MODEL'] || 'gpt-6.2-sol';

/** 주보 파일(PDF·이미지)을 GPT 로 읽어 예배 순서를 뽑는다. */
@Injectable()
export class WorshipOrderGptService {
  private readonly logger = new Logger(WorshipOrderGptService.name);
  // 앞단 nginx 가 60초(기본값)에 연결을 끊으므로, 그 전에 우리가 먼저 끝내고 안내 문구를 돌려준다.
  private readonly openai = new OpenAI({ apiKey: process.env['OPENAI_API_KEY'], maxRetries: 0, timeout: 55_000 });

  async extract(buffer: Buffer, mimetype: string, filename: string): Promise<WorshipOrderExtraction> {
    const base64 = buffer.toString('base64');
    const filePart: OpenAI.Chat.Completions.ChatCompletionContentPart =
      mimetype === 'application/pdf'
        ? { type: 'file', file: { file_data: `data:application/pdf;base64,${base64}`, filename } }
        : { type: 'image_url', image_url: { url: `data:${mimetype};base64,${base64}`, detail: 'high' } };
    try {
      const response = await this.openai.chat.completions.create({
        model: WORSHIP_ORDER_MODEL,
        reasoning_effort: 'low',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: WORSHIP_ORDER_PROMPT },
          { role: 'user', content: [{ type: 'text', text: '이 주보에서 예배 순서를 JSON 으로 뽑아 주세요.' }, filePart] },
        ],
        max_completion_tokens: 16000,
      });
      const content = response.choices[0]?.message?.content;
      return normalizeWorshipOrder(content ? JSON.parse(content) : {});
    } catch (e) {
      this.logger.error(`주보 예배 순서 추출 실패: ${(e as Error).message}`);
      throw new BadGatewayException('주보를 읽지 못했어요. 잠시 후 다시 시도하거나 더 선명한 파일을 올려 주세요.');
    }
  }
}
