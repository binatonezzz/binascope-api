import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { QueryEventsDto } from './dto/query-events.dto';
import { EventsService } from './events.service';

@ApiTags('events')
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @ApiOperation({ summary: 'Query decoded events with filters and cursor pagination' })
  @ApiOkResponse({ description: 'A page of events plus the next cursor' })
  query(@Query() dto: QueryEventsDto) {
    return this.events.query(dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single event, including raw XDR' })
  @ApiNotFoundResponse({ description: 'Event not found' })
  detail(@Param('id') id: string) {
    return this.events.findById(id);
  }
}
