import { pilotOffer } from '@second-opinion/contracts/consultations';

// Only public pricing lives here. The consultation API will own this route in #6.
export function GET() {
  return Response.json(pilotOffer);
}
