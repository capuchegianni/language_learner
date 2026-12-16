import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class CreateRuleDto {
  @IsString()
  @IsNotEmpty({ message: 'Rule title cannot be empty' })
  title!: string;

  @IsString()
  @IsNotEmpty({ message: 'Rule explanation cannot be empty' })
  explanation!: string;

  @IsString()
  @IsNotEmpty({ message: 'Rule examples cannot be empty' })
  examples!: string; // JSON string or text

  @IsOptional()
  @IsString()
  exceptions?: string;
}

export class UpdateRuleDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  title?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  explanation?: string;

  @IsOptional()
  @IsString()
  examples?: string;

  @IsOptional()
  @IsString()
  exceptions?: string;
}

export class RuleQueryDto {
  @IsOptional()
  @IsString()
  q?: string;
}

export class RuleProposalQueryDto {
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  refresh?: string;
}

export class ReplaceProposalDto {
  @ValidateIf((_, v) => v !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  index?: number;
}

export class GenerateRuleDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Rule title cannot be empty' })
  @MaxLength(150, { message: 'Rule title cannot exceed 150 characters' })
  @Matches(/[\p{L}\p{N}]/u, {
    message: 'Rule title must contain at least one letter or number',
  })
  title!: string;
}

export class DeleteRuleQueryDto {
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  deleteAssociatedLessons?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  deleteAssociatedWords?: boolean;
}
