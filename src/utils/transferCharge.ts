import type { Order, PaymentMethod } from '../types';

/** Fixed charge on an order paid by bank transfer, in naira. The database rules hold the same figure. */
export const BANK_TRANSFER_CHARGE = 100;
export const BANK_TRANSFER_CHARGE_LABEL = 'Bank Transfer Charge';

export const transferChargeFor = (method: PaymentMethod): number => (method === 'bank_transfer' ? BANK_TRANSFER_CHARGE : 0);

/** The charge on an order. Orders placed before the charge existed do not have the field and never get one. */
export const transferChargeOf = (o: Pick<Order, 'bankTransferCharge'>): number => o.bankTransferCharge ?? 0;

const nothingPaid = (o: Order) => ['pending', 'rejected'].includes(o.paymentStatus) && !(o.amountReceived ?? 0);

/** The customer can still change how they will pay: nothing has been reported or confirmed. */
export const canSwitchPaymentMethod = (o: Order): boolean =>
  o.bankTransferCharge !== undefined && nothingPaid(o) && ['awaiting_transport_fee', 'awaiting_payment'].includes(o.status);

/**
 * The charge after staff edit an order. It is set from the payment method, never added on top, so it can
 * only ever be there once. It stays as it is once money has come in, and older orders stay without one.
 */
export const transferChargeAfterEdit = (o: Order, method: PaymentMethod): number | undefined =>
  o.bankTransferCharge === undefined || method === o.paymentMethod || !nothingPaid(o) ? o.bankTransferCharge : transferChargeFor(method);
