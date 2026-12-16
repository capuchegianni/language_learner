import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as path from 'path';
import { LessonsService } from './lessons.service';
import { AuthenticatedGuard } from '../auth/authenticated.guard';
import { AiAccessGuard } from '../moderation/guards/ai-access.guard';
import { AuthenticatedRequest } from '../types/request';
import {
  DeleteLessonQueryDto,
  GenerateLessonDto,
  LessonQueryDto,
  SubmitLessonDto,
} from './dto/lesson.dto';

const uploadStorage = diskStorage({
  destination: './uploads',
  filename: (_req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    cb(null, `${file.fieldname}-${uniqueSuffix}${ext}`);
  },
});

@Controller('lessons')
@UseGuards(AuthenticatedGuard)
export class LessonsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Get('stats')
  async getStats(@Req() req: AuthenticatedRequest) {
    const userId = req.user.id;
    return this.lessonsService.getDashboardStats(userId);
  }

  @Post('generate')
  @UseGuards(AiAccessGuard)
  async generateLesson(
    @Req() req: AuthenticatedRequest,
    @Body() dto: GenerateLessonDto,
  ) {
    const userId = req.user.id;
    return this.lessonsService.generateLesson(userId, dto);
  }

  @Post(':id/attempts/:attemptNumber/submit')
  @UseGuards(AiAccessGuard)
  @UseInterceptors(
    FilesInterceptor('images', 3, {
      storage: uploadStorage,
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async submitAttempt(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('attemptNumber', ParseIntPipe) attemptNumber: number,
    @Body() dto: SubmitLessonDto,
    @UploadedFiles() files?: Array<Express.Multer.File>,
  ) {
    const user = req.user;
    const imagePaths = files && files.length > 0 ? files.map((f) => f.path) : undefined;
    return this.lessonsService.submitAttempt(user, id, attemptNumber, dto, imagePaths);
  }

  @Post(':id/attempts')
  async startOrResumeAttempt(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    const userId = req.user.id;
    return this.lessonsService.startOrResumeAttempt(userId, id);
  }

  @Delete(':id/attempts/:attemptNumber')
  async deleteAttempt(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('attemptNumber', ParseIntPipe) attemptNumber: number,
  ) {
    const userId = req.user.id;
    return this.lessonsService.deleteAttempt(userId, id, attemptNumber);
  }

  @Get()
  async getLessons(
    @Req() req: AuthenticatedRequest,
    @Query() query: LessonQueryDto,
  ) {
    const userId = req.user.id;
    return this.lessonsService.getLessons(userId, query);
  }

  @Get(':id')
  async getLessonById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    const userId = req.user.id;
    return this.lessonsService.getLessonById(userId, id);
  }

  @Delete(':id')
  async deleteLesson(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Query() query: DeleteLessonQueryDto,
  ) {
    const userId = req.user.id;
    return this.lessonsService.deleteLesson(
      userId,
      id,
      query.deleteAssociatedWords ?? false,
      query.deleteAssociatedRule ?? false,
    );
  }
}
