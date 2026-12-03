// 주보에서 뽑은 예배 순서. GPT 응답(신뢰할 수 없는 JSON)을 이 모양으로 정리한다.

export interface WorshipOrderItem {
  /** 순서 이름: 예배의 부름, 찬송, 대표기도, 성경봉독, 설교 … */
  item: string;
  /** 내용: 찬송 장·제목, 성경 장절, 설교 제목 등. 가사·본문 전문은 넣지 않는다. */
  detail: string | null;
  /** 맡은 사람: 김OO 장로, 다같이, 인도자 … */
  leader: string | null;
}

export interface WorshipOrderService {
  /** 예배 이름: 주일 1부 예배, 오후 예배 … (주보에 하나뿐이면 '주일 예배' 등) */
  name: string;
  items: WorshipOrderItem[];
}

export interface WorshipOrderExtraction {
  churchName: string | null;
  /** YYYY-MM-DD, 알 수 없으면 null */
  serviceDate: string | null;
  services: WorshipOrderService[];
}

const MAX_SERVICES = 6;
const MAX_ITEMS = 40;

function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

function date(v: unknown): string | null {
  const s = text(v, 20);
  if (!s) return null;
  const m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** GPT 가 돌려준 JSON 을 검증·정리한다. 순서 이름이 없는 줄과 빈 예배는 버린다. */
export function normalizeWorshipOrder(raw: unknown): WorshipOrderExtraction {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const services: WorshipOrderService[] = [];
  const list = Array.isArray(obj['services']) ? obj['services'] : [];
  for (const s of list.slice(0, MAX_SERVICES)) {
    if (!s || typeof s !== 'object') continue;
    const so = s as Record<string, unknown>;
    const items: WorshipOrderItem[] = [];
    for (const it of (Array.isArray(so['items']) ? so['items'] : []).slice(0, MAX_ITEMS)) {
      if (!it || typeof it !== 'object') continue;
      const io = it as Record<string, unknown>;
      const item = text(io['item'], 40);
      if (!item) continue;
      items.push({ item, detail: text(io['detail'], 120), leader: text(io['leader'], 40) });
    }
    if (items.length === 0) continue;
    services.push({ name: text(so['name'], 40) ?? `예배 ${services.length + 1}`, items });
  }
  return { churchName: text(obj['churchName'], 60), serviceDate: date(obj['serviceDate']), services };
}

export const WORSHIP_ORDER_PROMPT = `당신은 한국 교회 주보에서 '예배 순서'만 정확히 옮겨 적는 도우미입니다.
주어진 주보(PDF 또는 사진)를 읽고 아래 JSON 하나만 돌려주세요.

{
  "churchName": "교회 이름 또는 null",
  "serviceDate": "YYYY-MM-DD 또는 null (주보에 적힌 예배 날짜)",
  "services": [
    {
      "name": "예배 이름 (예: 주일 1부 예배, 주일 오후 예배). 하나뿐이면 주보에 적힌 이름, 없으면 '주일 예배'",
      "items": [
        { "item": "순서 이름 (예: 예배의 부름, 찬송, 대표기도, 성경봉독, 설교, 봉헌, 축도)", "detail": "내용 또는 null", "leader": "맡은 사람 또는 null" }
      ]
    }
  ]
}

규칙:
- 주보에 적힌 순서와 글자를 그대로 옮기고, 없는 내용을 지어내지 마세요. 읽을 수 없으면 null.
- detail 에는 찬송 장 번호와 제목(예: "찬송 21장 다 찬양하여라"), 성경 장절(예: "시편 23:1-6"), 설교 제목처럼 짧은 내용만 넣으세요.
- 찬송 가사, 성경 본문 전문, 교회 소식·광고 내용은 넣지 마세요.
- leader 에는 "김철수 장로", "다같이", "인도자"처럼 맡은 사람만 넣으세요.
- 예배가 여러 개(1부·2부·오후 등)이고 순서가 다르면 services 를 나눠 주세요. 같으면 하나로 합치세요.
- 예배 순서를 찾을 수 없으면 services 를 빈 배열로 두세요.`;
