-- 섬김의 사람들 그룹화: 그룹 이름(예: 교역자, 장로, 찬양팀). NULL 이면 그룹 없음.
-- 엔티티(OnchurchStaff.groupName)보다 먼저 운영 DB 에 적용해야 한다.
ALTER TABLE onchurch_staffs ADD COLUMN IF NOT EXISTS group_name VARCHAR(80) NULL;
