import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IOnchurchAlimtalkTemplateRepository } from '@/onchurch/master/domain/repository/onchurch-alimtalk-template.repository.interface';
import { OnchurchAlimtalkTemplate } from '@/onchurch/master/domain/entity/onchurch-alimtalk-template.entity';

@Injectable()
export class OnchurchAlimtalkTemplateRepository implements IOnchurchAlimtalkTemplateRepository {
  constructor(
    @InjectRepository(OnchurchAlimtalkTemplate)
    private readonly templateRepository: Repository<OnchurchAlimtalkTemplate>,
  ) {}

  async create(params: { ownerId: number; title: string; templateId: string }): Promise<number> {
    const template = await this.templateRepository.save(params);
    return template.id;
  }

  async findAll(): Promise<OnchurchAlimtalkTemplate[]> {
    return this.templateRepository.find({ order: { createdAt: 'DESC', id: 'DESC' } });
  }

  async findById(id: number): Promise<OnchurchAlimtalkTemplate | null> {
    return this.templateRepository.findOneBy({ id });
  }

  async findByTemplateId(templateId: string): Promise<OnchurchAlimtalkTemplate | null> {
    return this.templateRepository.findOneBy({ templateId });
  }

  async deleteById(id: number): Promise<void> {
    await this.templateRepository.delete({ id });
  }
}
