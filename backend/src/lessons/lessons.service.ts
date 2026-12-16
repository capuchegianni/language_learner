import { Injectable } from '@nestjs/common';
import { User } from '../generated/prisma/client';
import { LessonGeneratorService } from './services/lesson-generator.service';
import { LessonGradingService } from './services/lesson-grading.service';
import { LessonQueriesService } from './services/lesson-queries.service';
import { LessonAttemptsService } from './services/lesson-attempts.service';
import { GenerateLessonDto, LessonQueryDto, SubmitLessonDto } from './dto/lesson.dto';

@Injectable()
export class LessonsService {
  constructor(
    private readonly generatorService: LessonGeneratorService,
    private readonly gradingService: LessonGradingService,
    private readonly queriesService: LessonQueriesService,
    private readonly attemptsService: LessonAttemptsService,
  ) {}

  async generateLesson(userId: string, dto: GenerateLessonDto) {
    return this.generatorService.generateLesson(userId, dto);
  }

  async startOrResumeAttempt(userId: string, lessonId: string) {
    return this.attemptsService.startOrResumeAttempt(userId, lessonId);
  }

  async deleteAttempt(userId: string, lessonId: string, attemptNumber: number) {
    return this.attemptsService.deleteAttempt(userId, lessonId, attemptNumber);
  }

  async submitAttempt(
    user: User | string,
    lessonId: string,
    attemptNumber: number,
    dto: SubmitLessonDto,
    imagePaths?: string[],
  ) {
    return this.gradingService.submitAttempt(user, lessonId, attemptNumber, dto, imagePaths);
  }

  async getLessons(userId: string, options?: LessonQueryDto) {
    return this.queriesService.getLessons(userId, options);
  }

  async getLessonById(userId: string, id: string) {
    return this.queriesService.getLessonById(userId, id);
  }

  async deleteLesson(
    userId: string,
    id: string,
    deleteAssociatedWords = false,
    deleteAssociatedRule = false,
  ) {
    return this.queriesService.deleteLesson(
      userId,
      id,
      deleteAssociatedWords,
      deleteAssociatedRule,
    );
  }

  async getDashboardStats(userId: string) {
    return this.queriesService.getDashboardStats(userId);
  }
}
