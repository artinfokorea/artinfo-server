import { Injectable } from '@nestjs/common';
import { createHmac, randomBytes } from 'crypto';
import CoolsmsMessageService from 'coolsms-node-sdk';
import * as Sharp from 'sharp';
import { UploadImageIsNotValid } from '@/system/exception/system.exception';
import { Util } from '@/common/util/util';
import { UploadFile } from '@/common/type/type';
import { ImageRepository } from '@/system/repository/image.repository';
import { CreateImagesCommand } from '@/system/dto/command/create-images.command';
import { ImageCreator } from '@/system/repository/operation/image.creator';
import { ImageEntity } from '@/system/entity/image.entity';
import * as moment from 'moment/moment';
import { AwsS3Service } from '@/aws/s3/aws-s3.service';
import { AwsSesService } from '@/aws/ses/aws-ses.service';
import { RedisRepository } from '@/common/redis/redis-repository.service';

// CoolSMS 에 등록된 카카오 알림톡 템플릿(검수 상태 포함).
export type KakaoAlimtalkTemplate = {
  templateId: string;
  name: string;
  content: string;
  variables: string[];
  status: string;
  channelId: string;
};

export type ImageMeta = {
  hash: string;
  filename: string;
  mimeType: string;
  extension: string;
  buffer: Buffer;
  width: number;
  height: number;
  size: number;
};

@Injectable()
export class SystemService {
  private readonly messageService: CoolsmsMessageService;

  constructor(
    private readonly awsS3Service: AwsS3Service,
    private readonly imageRepository: ImageRepository,
    private readonly redisRepository: RedisRepository,
    private readonly awsSesService: AwsSesService,
  ) {
    this.messageService = new CoolsmsMessageService(process.env['COOL_SMS_API_KEY']!, process.env['COOL_SMS_SECRET_KEY']!);
  }

  async sendEmail(to: string | string[], subject: string, html: string, from?: string) {
    await this.awsSesService.send(to, subject, html, from);
  }

  async sendApplyJobAlarmSMS(to: string) {
    await this.messageService.sendOne({
      from: process.env['COOL_SMS_SENDER_NUMBER']!,
      to: to,
      subject: '[ 아트인포 ]',
      text: `채용 신청이 도착했어요\n신청내역을 확인해주세요.
      내 프로필  >  내 활동\n\nhttps://artinfokorea.com\n\n아트인포 드림
      `,
      autoTypeDetect: true,
    });
  }

  async sendSMS(to: string, text: string, subject: string = '[ 아트인포 - 레슨 신청 ]') {
    console.log(process.env['COOL_SMS_SENDER_NUMBER']);
    await this.messageService.sendOne({
      from: process.env['COOL_SMS_SENDER_NUMBER']!,
      to: to,
      subject,
      text: text,
      autoTypeDetect: true,
    });
  }

  async sendVerificationNumber(to: string, verificationNumber: string) {
    await this.messageService.sendOne({
      from: process.env['COOL_SMS_SENDER_NUMBER']!,
      to: to,
      text: `[아트인포] 인증 번호: ${verificationNumber}`,
      autoTypeDetect: true,
    });
  }

  async sendOnchurchVerificationNumber(to: string, verificationNumber: string) {
    await this.messageService.sendOne({
      from: process.env['COOL_SMS_SENDER_NUMBER']!,
      to: to,
      text: `[온교회] 인증 번호: ${verificationNumber}`,
      autoTypeDetect: true,
    });
  }

  // options.pfId: 발신 채널(없으면 COOL_SMS_KAKAO_PF_ID).
  // options.smsFallback: 카카오톡 미사용 등으로 알림톡이 실패하면 options.text 로 문자 대체 발송한다.
  async sendAlimtalk(to: string, templateId: string, variables: Record<string, string>, options: { pfId?: string; text?: string; smsFallback?: boolean } = {}) {
    await this.messageService.sendOne({
      from: process.env['COOL_SMS_SENDER_NUMBER']!,
      to,
      text: options.text ?? '알림톡 발송',
      kakaoOptions: {
        pfId: options.pfId ?? process.env['COOL_SMS_KAKAO_PF_ID']!,
        templateId,
        variables,
        disableSms: !options.smsFallback,
        adFlag: false,
      },
    } as any);
  }

  // CoolSMS 에서 알림톡 템플릿을 조회한다. 없는 템플릿(404)이거나 ID 형식이 틀리면(400) null.
  async getKakaoAlimtalkTemplate(templateId: string): Promise<KakaoAlimtalkTemplate | null> {
    const date = new Date().toISOString();
    const salt = randomBytes(16).toString('hex');
    const signature = createHmac('sha256', process.env['COOL_SMS_SECRET_KEY']!)
      .update(date + salt)
      .digest('hex');
    const res = await fetch(`https://api.coolsms.co.kr/kakao/v2/templates/${encodeURIComponent(templateId)}`, {
      headers: { Authorization: `HMAC-SHA256 apiKey=${process.env['COOL_SMS_API_KEY']}, date=${date}, salt=${salt}, signature=${signature}` },
    });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new Error(`CoolSMS 템플릿 조회 실패 (${res.status})`);
    const body = (await res.json()) as any;
    if (!body?.templateId) return null;
    return {
      templateId: body.templateId,
      name: body.name ?? '',
      content: body.content ?? '',
      variables: Array.isArray(body.variables) ? body.variables.map((v: { name: string }) => v.name) : [],
      status: body.status ?? '',
      channelId: body.channelId ?? '',
    };
  }

  async getUploadImageMetaOrThrow(uploadFile: UploadFile, compress: boolean): Promise<ImageMeta> {
    let imageBuffer: Buffer;

    let imageMetadata = await Sharp(uploadFile.buffer).metadata();

    try {
      imageBuffer = uploadFile.buffer;
    } catch (e) {
      throw new UploadImageIsNotValid();
    }

    if (compress) {
      imageBuffer = await Sharp(imageBuffer).resize(540, null, { withoutEnlargement: true }).jpeg({ quality: 80 }).withMetadata().toBuffer();
      imageMetadata = await Sharp(imageBuffer).rotate().metadata();
    }

    if (
      !imageMetadata.width ||
      !imageMetadata.height ||
      !imageMetadata.format ||
      !imageMetadata.size ||
      !['png', 'jpeg', 'jpg', 'webp', 'heif', 'gif'].includes(imageMetadata.format)
    ) {
      throw new UploadImageIsNotValid();
    }

    return {
      hash: new Util().generateRandomString(11),
      filename: Buffer.from(uploadFile.originalname, 'ascii').toString('utf8'),
      mimeType: `image/${imageMetadata.format}`,
      extension: imageMetadata.format,
      buffer: imageBuffer,
      width: imageMetadata.width,
      height: imageMetadata.height,
      size: imageMetadata.size,
    };
  }

  async getUploadImageMetasOrThrow(uploadFiles: UploadFile[], compress: boolean): Promise<ImageMeta[]> {
    const imageMetas: ImageMeta[] = [];
    for (const uploadFile of uploadFiles) {
      imageMetas.push(await this.getUploadImageMetaOrThrow(uploadFile, compress));
    }
    return imageMetas;
  }

  async createImageMany(command: CreateImagesCommand): Promise<ImageEntity[]> {
    const imageMetas = await this.getUploadImageMetasOrThrow(command.files, command.compress);

    const imageCreators = await Promise.all(
      imageMetas.map(async imageMeta => {
        const groupPath = ['upload', command.userId, 'images', moment().format('YYYYMMDD')].join('/');
        const filename = imageMeta.hash + '.' + Date.now() + '.' + imageMeta.extension;
        const path = [groupPath, 'original', filename].join('/');

        const result = await this.awsS3Service.uploadStream(imageMeta.buffer, imageMeta.mimeType, path);
        if (result == null) {
          throw new UploadImageIsNotValid();
        }

        return new ImageCreator({
          userId: command.userId,
          target: command.target,
          originalFilename: imageMeta.filename,
          groupPath: groupPath,
          savedFilename: filename,
          savedPath: result.key,
          mimeType: imageMeta.mimeType,
          width: imageMeta.width,
          height: imageMeta.height,
          size: imageMeta.size,
        });
      }),
    );

    const imageIds = await this.imageRepository.createMany(imageCreators);

    return this.imageRepository.findManyByIds(imageIds);
  }

  // 이미지가 아닌 일반 첨부파일을 S3에 업로드한다. 이미지 처리(Sharp)를 거치지 않으며,
  // 다운로드 시 원본 파일명이 유지되도록 Content-Disposition(attachment)을 지정한다.
  async uploadFiles(userId: number, files: UploadFile[]): Promise<UploadedFileMeta[]> {
    const results: UploadedFileMeta[] = [];

    for (const file of files) {
      const originalFilename = Buffer.from(file.originalname, 'ascii').toString('utf8');
      const extension = originalFilename.includes('.') ? originalFilename.split('.').pop()! : 'bin';
      const hash = new Util().generateRandomString(11);
      const groupPath = ['upload', userId, 'files', moment().format('YYYYMMDD')].join('/');
      const savedFilename = hash + '.' + Date.now() + '.' + extension;
      const path = [groupPath, savedFilename].join('/');

      // RFC 5987 형식으로 한글 등 비ASCII 파일명을 안전하게 인코딩한다.
      const disposition = `attachment; filename*=UTF-8''${encodeURIComponent(originalFilename)}`;
      const mimeType = file.mimetype || 'application/octet-stream';

      const result = await this.awsS3Service.uploadStream(file.buffer, mimeType, path, disposition);
      if (result == null) {
        throw new UploadImageIsNotValid();
      }

      results.push({ url: result.location, name: originalFilename, size: file.size, mimeType });
    }

    return results;
  }

  // 배너 등 페이지에서 바로 재생하는 영상 업로드. 첨부파일과 달리 Content-Disposition을
  // 지정하지 않아 브라우저에서 인라인 스트리밍 재생된다.
  async uploadVideos(userId: number, files: UploadFile[]): Promise<UploadedFileMeta[]> {
    const results: UploadedFileMeta[] = [];

    for (const file of files) {
      const mimeType = file.mimetype || '';
      if (!mimeType.startsWith('video/')) {
        throw new UploadImageIsNotValid();
      }
      const originalFilename = Buffer.from(file.originalname, 'ascii').toString('utf8');
      const extension = originalFilename.includes('.') ? originalFilename.split('.').pop()! : 'mp4';
      const hash = new Util().generateRandomString(11);
      const groupPath = ['upload', userId, 'videos', moment().format('YYYYMMDD')].join('/');
      const savedFilename = hash + '.' + Date.now() + '.' + extension;
      const path = [groupPath, savedFilename].join('/');

      const result = await this.awsS3Service.uploadStream(file.buffer, mimeType, path);
      if (result == null) {
        throw new UploadImageIsNotValid();
      }

      results.push({ url: result.location, name: originalFilename, size: file.size, mimeType });
    }

    return results;
  }

  async deleteCaching() {
    // 실시간 검색어 결산 히스토리(trend:archive:*)는 캐시가 아니라 데이터라 비우지 않는다
    await this.redisRepository.deleteAllExcept(['trend:archive:']);
  }
}

export type UploadedFileMeta = {
  url: string;
  name: string;
  size: number;
  mimeType: string;
};
