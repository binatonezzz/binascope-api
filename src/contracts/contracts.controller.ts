import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ContractsService } from './contracts.service';

@ApiTags('contracts')
@Controller('contracts')
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get()
  @ApiOperation({ summary: 'List indexed contracts' })
  @ApiOkResponse({ description: 'All contracts known to the indexer' })
  list() {
    return this.contracts.list();
  }

  @Get(':contractId')
  @ApiOperation({ summary: 'Get a contract and its indexing stats' })
  @ApiNotFoundResponse({ description: 'Contract is not registered' })
  async detail(@Param('contractId') contractId: string) {
    const contract = await this.contracts.findById(contractId);
    if (!contract) {
      throw new NotFoundException(`Contract ${contractId} is not indexed`);
    }
    const stats = await this.contracts.stats(contractId);
    return { ...contract, stats };
  }
}
