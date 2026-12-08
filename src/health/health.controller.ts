import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Liveness and readiness probe' })
  @ApiOkResponse({ description: 'Service and database status' })
  async check(): Promise<{
    status: 'ok' | 'degraded';
    database: 'up' | 'down';
    uptimeSeconds: number;
    timestamp: string;
  }> {
    const databaseUp = await this.prisma.ping();
    return {
      status: databaseUp ? 'ok' : 'degraded',
      database: databaseUp ? 'up' : 'down',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
