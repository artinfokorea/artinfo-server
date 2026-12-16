import { OnchurchAlimtalkTemplate } from '@/onchurch/master/domain/entity/onchurch-alimtalk-template.entity';

export const ONCHURCH_ALIMTALK_TEMPLATE_REPOSITORY = Symbol('ONCHURCH_ALIMTALK_TEMPLATE_REPOSITORY');

export interface IOnchurchAlimtalkTemplateRepository {
  create(params: { ownerId: number; title: string; templateId: string }): Promise<number>;
  findAll(): Promise<OnchurchAlimtalkTemplate[]>;
  findById(id: number): Promise<OnchurchAlimtalkTemplate | null>;
  findByTemplateId(templateId: string): Promise<OnchurchAlimtalkTemplate | null>;
  deleteById(id: number): Promise<void>;
}
