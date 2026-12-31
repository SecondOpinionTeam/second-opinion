import { Controller, Get, Header } from '@nestjs/common';
import { type PilotPricing, pilotOffer } from '@second-opinion/contracts/consultations';
import { Public } from '../auth/signed-in.guard.js';

@Controller('pilot-offer')
@Public()
export class PilotOfferController {
  @Get()
  @Header('Cache-Control', 'no-store')
  offer(): PilotPricing {
    return pilotOffer;
  }
}
