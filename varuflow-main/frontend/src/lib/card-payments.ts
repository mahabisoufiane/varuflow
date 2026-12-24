// Card payments to the companies that use Varuflow are off until each company is paid through
// its own Stripe account. The server refuses them too: backend/app/services/card_payments.py
export const CARD_PAYMENTS_OPEN: boolean = false;
