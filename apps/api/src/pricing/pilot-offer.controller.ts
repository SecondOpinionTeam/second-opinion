import { Controller, Get, Header } from '@nestjs/common';
import { type PilotPricing, pilotOffer } from '@second-opinion/contracts/consultations';

@Controller('pilot-offer')
export class PilotOfferController {
  @Get()
  @Header('Cache-Control', 'no-store')
  offer(): PilotPricing {
    return pilotOffer;
  }
}
