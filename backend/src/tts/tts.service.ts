import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { PrismaService } from '../prisma/prisma.service';
import {
  resolveEdgeVoice,
  TTS_CONNECTION_TIMEOUT_MS,
  TTS_SYNTHESIS_TIMEOUT_MS,
} from './tts.constants';

function normalizeTtsText(input: string): string {
  return input
    .normalize('NFC')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
}

function escapeSsml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);
  private readonly inFlight = new Map<string, Promise<Buffer>>();

  constructor(private readonly prisma: PrismaService) {}

  async getOrCreateAudio(rawText: string, rawLang?: string): Promise<Buffer> {
    const normalizedText = normalizeTtsText(rawText);
    if (!normalizedText) {
      throw new BadRequestException('Text to synthesize cannot be empty.');
    }

    const { language, voice } = resolveEdgeVoice(rawLang);
    const inflightKey = `${voice}:${normalizedText}`;
    const existingRequest = this.inFlight.get(inflightKey);
    if (existingRequest) {
      return existingRequest;
    }

    const cached = await this.prisma.ttsCacheEntry.findUnique({
      where: {
        voice_text: {
          voice,
          text: normalizedText,
        },
      },
      select: {
        audioData: true,
      },
    });

    if (cached && cached.audioData.byteLength > 0) {
      return Buffer.from(
        cached.audioData.buffer,
        cached.audioData.byteOffset,
        cached.audioData.byteLength,
      );
    }

    const requestPromise = this.synthesizeAndPersist(
      normalizedText,
      language,
      voice,
    ).finally(() => {
      this.inFlight.delete(inflightKey);
    });

    this.inFlight.set(inflightKey, requestPromise);
    return requestPromise;
  }

  private async synthesizeAndPersist(
    text: string,
    language: string,
    voice: string,
  ): Promise<Buffer> {
    const audioBuffer = await this.synthesizeBuffer(text, voice);

    try {
      await this.prisma.ttsCacheEntry.create({
        data: {
          text,
          language,
          voice,
          audioData: new Uint8Array(audioBuffer),
        },
      });
    } catch (err: unknown) {
      this.logger.error(`Failed to cache TTS audio for voice=${voice}: ${String(err)}`);
    }

    return audioBuffer;
  }

  private async synthesizeBuffer(text: string, voice: string): Promise<Buffer> {
    const tts = new MsEdgeTTS({
      enableLogger: false,
      connectionTimeoutMs: TTS_CONNECTION_TIMEOUT_MS,
      synthesisTimeoutMs: TTS_SYNTHESIS_TIMEOUT_MS,
    });

    try {
      await tts.setMetadata(
        voice,
        OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
      );

      const { audioStream } = tts.toStream(escapeSsml(text));
      const chunks: Buffer[] = [];

      for await (const chunk of audioStream) {
        chunks.push(
          Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array),
        );
      }

      const audioBuffer = Buffer.concat(chunks);
      if (audioBuffer.length === 0) {
        throw new Error('Empty audio buffer returned by Edge TTS');
      }

      return audioBuffer;
    } catch (err: unknown) {
      if (err instanceof BadRequestException) {
        throw err;
      }
      this.logger.warn(
        `Neural TTS synthesis failed for voice=${voice}: ${String(err)}`,
      );
      throw new ServiceUnavailableException(
        'Pronunciation audio is temporarily unavailable.',
      );
    } finally {
      tts.close();
    }
  }
}
