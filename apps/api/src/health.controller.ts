import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Health } from '@jobmatch/shared';
import { Public } from './common/public.decorator';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  @Get()
  check(): Health {
    return { status: 'ok', service: 'api', time: new Date().toISOString() };
  }
}
