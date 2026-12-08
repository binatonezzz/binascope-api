import { Injectable, NotFoundException } from '@nestjs/common';
import type { Webhook } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateWebhookDto } from './dto/webhook.dto';
import { generateSecret } from './signature';

@Injectable()
export class WebhooksService {
  constructor(private readonly prisma: PrismaService) {}

  async create(account: string, dto: CreateWebhookDto): Promise<Webhook> {
    const contract = await this.prisma.contract.findUnique({
      where: { contractId: dto.contractId },
      select: { id: true },
    });
    if (!contract) {
      throw new NotFoundException(
        `Contract ${dto.contractId} is not registered in SorobanScope`,
      );
    }

    return this.prisma.webhook.create({
      data: {
        account,
        contractId: dto.contractId,
        eventName: dto.eventName ?? null,
        url: dto.url,
        secret: generateSecret(),
      },
    });
  }

  list(account: string) {
    return this.prisma.webhook.findMany({
      where: { account },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { deliveries: true } } },
    });
  }

  async remove(account: string, id: string): Promise<{ id: string; deleted: true }> {
    const webhook = await this.getOwned(account, id);
    await this.prisma.webhook.delete({ where: { id: webhook.id } });
    return { id: webhook.id, deleted: true };
  }

  async deliveries(account: string, id: string, limit: number) {
    await this.getOwned(account, id);
    return this.prisma.webhookDelivery.findMany({
      where: { webhookId: id },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  private async getOwned(account: string, id: string): Promise<Webhook> {
    const webhook = await this.prisma.webhook.findUnique({ where: { id } });
    if (!webhook || webhook.account !== account) {
      throw new NotFoundException(`Webhook ${id} not found`);
    }
    return webhook;
  }
}
