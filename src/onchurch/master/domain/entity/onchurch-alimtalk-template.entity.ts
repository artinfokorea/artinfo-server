import { BaseEntity, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

// 마스터가 저장한 알림톡 템플릿. 본문·변수·검수 상태는 저장하지 않고 CoolSMS 에서 조회한다.
@Entity('onchurch_alimtalk_templates')
export class OnchurchAlimtalkTemplate extends BaseEntity {
  @PrimaryGeneratedColumn('increment', { name: 'id' })
  id: number;

  @Column({ type: 'int', name: 'owner_id' })
  ownerId: number;

  @Column({ type: 'varchar', name: 'title' })
  title: string;

  @Column({ type: 'varchar', name: 'template_id' })
  templateId: string;

  @CreateDateColumn({ type: 'timestamp', name: 'created_at' })
  createdAt: Date;
}
