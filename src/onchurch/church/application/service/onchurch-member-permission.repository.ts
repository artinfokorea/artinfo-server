import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** 교회 대표가 회원에게 맡기는 관리 영역. 하나라도 있으면 관리자 페이지에 들어와 맡은 영역만 본다. */
export const ONCHURCH_AREAS = ['site', 'saints', 'finance', 'ppt'] as const;
export type OnchurchArea = (typeof ONCHURCH_AREAS)[number];

/**
 * 교회 마스터 — 모든 영역 + 결제·자료 + 권한 정하기(마스터 주기 포함). 교회를 만든 사람은 늘 마스터.
 * (온교회 운영자 계정 등급 ONCHURCH_USER_ROLE.MASTER 와는 다른 것 — 교회 안의 권한이다)
 */
export const CHURCH_MASTER = 'master' as const;
export const ONCHURCH_PERMISSIONS = [CHURCH_MASTER, ...ONCHURCH_AREAS] as const;
export type OnchurchPermission = (typeof ONCHURCH_PERMISSIONS)[number];

export function isOnchurchArea(v: unknown): v is OnchurchArea {
  return typeof v === 'string' && (ONCHURCH_AREAS as readonly string[]).includes(v);
}

export function isOnchurchPermission(v: unknown): v is OnchurchPermission {
  return typeof v === 'string' && (ONCHURCH_PERMISSIONS as readonly string[]).includes(v);
}

/** 권한은 늘 같은 순서로 */
export function sortPermissions(perms: Iterable<OnchurchPermission>): OnchurchPermission[] {
  const set = new Set(perms);
  return ONCHURCH_PERMISSIONS.filter(a => set.has(a));
}

/** 마스터는 모든 영역을 가진다 */
export function areasFrom(perms: OnchurchPermission[]): OnchurchArea[] {
  return perms.includes(CHURCH_MASTER) ? [...ONCHURCH_AREAS] : ONCHURCH_AREAS.filter(a => perms.includes(a));
}

/**
 * 회원별 권한(마스터·영역). 줄이 없는 관리자(role=admin)는 이 기능 전에 관리자가 된 사람이라 마스터로 본다
 * (2026-12-13 사용자 결정: 기존 관리자는 마스터로 이관). 권한을 한 번이라도 정하면 줄이 생긴다.
 * 교회를 만든 사람(최고 마스터)은 줄 없이 늘 전부이고, 다른 마스터도 바꾸거나 내보낼 수 없다.
 */
@Injectable()
export class OnchurchMemberPermissionRepository implements OnModuleInit {
  private readonly logger = new Logger(OnchurchMemberPermissionRepository.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS onchurch_member_permissions (
          church_id INTEGER NOT NULL,
          user_id INTEGER NOT NULL,
          areas VARCHAR(100) NOT NULL DEFAULT '',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (church_id, user_id)
        )`);
    } catch (e) {
      this.logger.error(`온교회 회원 권한 테이블 준비 실패: ${(e as Error).message}`);
    }
  }

  /** 정해 둔 영역. 줄이 없으면 null */
  async find(churchId: number, userId: number): Promise<OnchurchPermission[] | null> {
    const rows: { areas: string }[] = await this.dataSource.query(`SELECT areas FROM onchurch_member_permissions WHERE church_id = $1 AND user_id = $2`, [
      churchId,
      userId,
    ]);
    return rows.length ? parse(rows[0].areas) : null;
  }

  async findByChurch(churchId: number): Promise<Map<number, OnchurchPermission[]>> {
    const rows: { user_id: number; areas: string }[] = await this.dataSource.query(
      `SELECT user_id, areas FROM onchurch_member_permissions WHERE church_id = $1`,
      [churchId],
    );
    return new Map(rows.map(r => [Number(r.user_id), parse(r.areas)]));
  }

  async save(churchId: number, userId: number, perms: OnchurchPermission[]): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO onchurch_member_permissions (church_id, user_id, areas) VALUES ($1, $2, $3)
       ON CONFLICT (church_id, user_id) DO UPDATE SET areas = EXCLUDED.areas, updated_at = now()`,
      [churchId, userId, sortPermissions(perms).join(',')],
    );
  }
}

function parse(raw: string): OnchurchPermission[] {
  return sortPermissions((raw ?? '').split(',').filter(isOnchurchPermission));
}
