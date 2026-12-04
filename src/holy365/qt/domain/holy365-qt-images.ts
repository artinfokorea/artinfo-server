/** QT 사진 — 묵상하며 남기고 싶은 사진. 긴 변 1600px WebP 로 줄여(비율 유지) 우리 버킷에 저장한다 */
export const HOLY365_QT_MAX_IMAGES = 6;
export const HOLY365_QT_IMAGE_MAX_SIDE = 1600;

export function qtImagePath(userId: number, random: string, now: number): string {
  return `holy365/qt/${userId}/${random}.${now}.webp`;
}

/** 그 사용자가 우리 버킷 QT 경로에 올린 사진만 (남의 URL · 외부 URL 거부) */
export function isQtImageUrl(url: string, userId: number): boolean {
  try {
    const parsed = new URL(url);
    return /^artinfo\.s3\.[a-z0-9-]+\.amazonaws\.com$/.test(parsed.host) && new RegExp(`^/[^/]+/holy365/qt/${userId}/[^/]+\\.webp$`).test(parsed.pathname);
  } catch {
    return false;
  }
}

/** 중복을 빼고 순서를 지킨다. 6장을 넘거나 하나라도 허용되지 않으면 null */
export function sanitizeQtImages(images: unknown, userId: number): string[] | null {
  if (!Array.isArray(images)) return null;
  if (!images.every(url => typeof url === 'string' && isQtImageUrl(url, userId))) return null;

  const unique = [...new Set(images as string[])];
  return unique.length > HOLY365_QT_MAX_IMAGES ? null : unique;
}
