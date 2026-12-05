/** QT 해시태그 — 나중에 같은 주제의 QT 를 모아 보려고 붙인다 (#감사 #기도제목) */
export const HOLY365_QT_MAX_TAGS = 10;
export const HOLY365_QT_TAG_MAX_LENGTH = 20;

const TAG = /^[\p{L}\p{N}_]+$/u;

/** 앞의 # · 공백을 떼고, 영문은 소문자로. 글자 · 숫자 · _ 로 20자까지가 아니면 null */
export function normalizeQtTag(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const tag = value
    .normalize('NFC')
    .replace(/^[\s#]+/, '')
    .replace(/\s+/g, '')
    .toLowerCase();

  return tag && tag.length <= HOLY365_QT_TAG_MAX_LENGTH && TAG.test(tag) ? tag : null;
}

/** 정리한 뒤 중복을 빼고 순서를 지킨다. 10개를 넘거나 하나라도 쓸 수 없으면 null */
export function normalizeQtTags(values: unknown): string[] | null {
  if (!Array.isArray(values)) return null;
  const tags = values.map(normalizeQtTag);
  if (tags.some(tag => tag === null)) return null;

  const unique = [...new Set(tags as string[])];
  return unique.length > HOLY365_QT_MAX_TAGS ? null : unique;
}
