-- 교회 소개 탭 순서(greeting·vision·history·staff). 빈 배열이면 기본 순서.
-- 엔티티(OnchurchChurch.aboutTabOrder)보다 먼저 운영 DB 에 적용해야 한다.
ALTER TABLE onchurch_churches ADD COLUMN IF NOT EXISTS about_tab_order JSONB NOT NULL DEFAULT '[]'::jsonb;
