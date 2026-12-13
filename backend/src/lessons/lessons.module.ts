import { Module } from '@nestjs/common';
import { LessonsController } from './lessons.controller';
import { LessonsService } from './lessons.service';
import { LessonGeneratorService } from './services/lesson-generator.service';
import { LessonGradingService } from './services/lesson-grading.service';
import { LessonQueriesService } from './services/lesson-queries.service';
import { LessonAttemptsService } from './services/lesson-attempts.service';
import { AiModule } from '../ai/ai.module';
import { UsageModule } from '../usage/usage.module';
import { ModerationModule } from '../moderation/moderation.module';

@Module({
  imports: [AiModule, UsageModule, ModerationModule],
  controllers: [LessonsController],
  providers: [
    LessonsService,
    LessonGeneratorService,
    LessonGradingService,
    LessonQueriesService,
    LessonAttemptsService,
  ],
  exports: [
    LessonsService,
    LessonGeneratorService,
    LessonGradingService,
    LessonQueriesService,
    LessonAttemptsService,
  ],
})
export class LessonsModule {}
