import {
  Controller,
  Get,
  HttpStatus,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthenticatedGuard } from '../auth/authenticated.guard';
import { SynthesizeTtsDto } from './dto/synthesize-tts.dto';
import { TTS_CACHE_CONTROL_HEADER } from './tts.constants';
import { TtsService } from './tts.service';

@Controller('tts')
@UseGuards(AuthenticatedGuard)
export class TtsController {
  constructor(private readonly ttsService: TtsService) {}

  @Get()
  async synthesize(
    @Query() query: SynthesizeTtsDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    // Load cached MP3 bytes from SQLite or synthesize on demand
    const audioBuffer = await this.ttsService.getOrCreateAudio(
      query.text,
      query.lang,
    );
    const totalLength = audioBuffer.length;

    // Advertise MP3 type, byte-range support, and 1-year immutable browser caching
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', TTS_CACHE_CONTROL_HEADER);

    // Handle HTTP Range requests (e.g. Safari's initial `bytes=0-1` audio probe)
    const rangeHeader = req.headers.range;
    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) {
        res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
        res.setHeader('Content-Range', `bytes */${totalLength}`);
        res.end();
        return;
      }

      // Parse the three RFC 7233 byte-range forms: start-end, start-, and -suffix
      const [, startStr, endStr] = match;
      let start = -1;
      let end = -1;

      if (startStr !== '' && endStr !== '') {
        // Explicit range (e.g. bytes=0-1); clamp end to buffer length
        const parsedStart = Number.parseInt(startStr, 10);
        const parsedEnd = Number.parseInt(endStr, 10);
        if (parsedStart <= parsedEnd) {
          start = parsedStart;
          end = Math.min(parsedEnd, totalLength - 1);
        }
      } else if (startStr !== '' && endStr === '') {
        // Open-ended range (e.g. bytes=500-) to the end of the buffer
        start = Number.parseInt(startStr, 10);
        end = totalLength - 1;
      } else if (startStr === '' && endStr !== '') {
        // Suffix range (e.g. bytes=-500): last N bytes of the buffer
        const suffixLength = Number.parseInt(endStr, 10);
        if (suffixLength > 0) {
          start = Math.max(totalLength - suffixLength, 0);
          end = totalLength - 1;
        }
      }

      // Reject out-of-bounds or invalid byte ranges with 416
      if (start < 0 || start >= totalLength || start > end) {
        res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
        res.setHeader('Content-Range', `bytes */${totalLength}`);
        res.end();
        return;
      }

      // Slice requested bytes (zero-copy view) and reply with 206 Partial Content
      const chunk = audioBuffer.subarray(start, end + 1);
      res.status(HttpStatus.PARTIAL_CONTENT);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalLength}`);
      res.setHeader('Content-Length', chunk.length);
      res.end(chunk);
      return;
    }

    // No Range header: send the full MP3 buffer with 200 OK
    res.status(HttpStatus.OK);
    res.setHeader('Content-Length', totalLength);
    res.end(audioBuffer);
  }
}
