import { IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { TTS_MAX_TEXT_LENGTH } from '../tts.constants';

export class SynthesizeTtsDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(TTS_MAX_TEXT_LENGTH)
  text!: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(16)
  lang?: string;
}
