import { Injectable } from '@nestjs/common';
import { AdminInquiriesRepository } from '@/admin/repository/admin-inquiries.repository';
import { AdminInquiriesResponse, AdminInquiryDetailResponse } from '@/admin/dto/admin-inquiries.response';
import { maskEmail } from '@/admin/dto/admin-stats.response';
import { clampPage, clampSize } from '@/admin/domain/admin-users.policy';
import { AdminInquiryNotFound } from '@/admin/domain/artinfo-admin.exception';

@Injectable()
export class AdminInquiriesService {
  constructor(private readonly repository: AdminInquiriesRepository) {}

  async list(args: { page?: number; size?: number }): Promise<AdminInquiriesResponse> {
    const page = clampPage(args.page);
    const size = clampSize(args.size);
    const { total, rows } = await this.repository.findPage(page, size);
    return { total, page, size, totalPages: Math.ceil(total / size), inquiries: rows.map(row => ({ ...row, email: maskEmail(row.email) })) };
  }

  async detail(id: number): Promise<AdminInquiryDetailResponse> {
    const inquiry = await this.repository.findById(id);
    if (!inquiry) throw new AdminInquiryNotFound();
    return inquiry;
  }
}
