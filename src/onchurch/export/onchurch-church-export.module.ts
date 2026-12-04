import { Module } from '@nestjs/common';
import { AwsS3Service } from '@/aws/s3/aws-s3.service';
import { OnchurchChurchModule } from '@/onchurch/church/onchurch-church.module';
import { OnchurchChurchExportController } from '@/onchurch/export/onchurch-church-export.controller';
import { OnchurchChurchExportService } from '@/onchurch/export/onchurch-church-export.service';

@Module({
  imports: [OnchurchChurchModule],
  controllers: [OnchurchChurchExportController],
  providers: [AwsS3Service, OnchurchChurchExportService],
})
export class OnchurchChurchExportModule {}
