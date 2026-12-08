import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAccount } from '../auth/current-account.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateWebhookDto } from './dto/webhook.dto';
import { WebhooksService } from './webhooks.service';

@ApiTags('webhooks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Post()
  @ApiOperation({ summary: 'Subscribe to a contract (optionally filtered by event name)' })
  @ApiCreatedResponse({ description: 'Created webhook, including its HMAC signing secret' })
  create(@CurrentAccount() account: string, @Body() dto: CreateWebhookDto) {
    return this.webhooks.create(account, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List your webhooks' })
  list(@CurrentAccount() account: string) {
    return this.webhooks.list(account);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a webhook and its delivery history' })
  remove(@CurrentAccount() account: string, @Param('id') id: string) {
    return this.webhooks.remove(account, id);
  }

  @Get(':id/deliveries')
  @ApiOperation({ summary: 'Delivery log for a webhook' })
  @ApiOkResponse({ description: 'Most recent delivery attempts' })
  deliveries(
    @CurrentAccount() account: string,
    @Param('id') id: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ) {
    return this.webhooks.deliveries(account, id, Math.min(limit ?? 50, 200));
  }
}
