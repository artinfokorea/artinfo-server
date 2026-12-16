-- 마스터가 교회 관리자 페이지에 대표 계정으로 들어간 세션 표시 (2026-12-16)
ALTER TABLE onchurch_auths ADD COLUMN IF NOT EXISTS impersonated_by INT NULL;
