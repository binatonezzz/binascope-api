import { Global, Module } from '@nestjs/common';
import { DecoderService } from './decoder.service';

@Global()
@Module({
  providers: [DecoderService],
  exports: [DecoderService],
})
export class DecoderModule {}
