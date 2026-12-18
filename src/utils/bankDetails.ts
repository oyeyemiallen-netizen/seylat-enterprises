import { StoreProfile } from '../types';

/**
 * Seylat Enterprises' official account for customer payments. Every screen, the invoice and the
 * receipt read the account through bankDetails() below, so the details are the same everywhere.
 * The owner can change them in Settings > Store settings; until then these are used.
 */
export const SEYLAT_BANK_ACCOUNT = {
  accountName: 'SEYLAT ENTERPRISES',
  bankName: 'Access Bank',
  accountNumber: '0093402425',
} as const;

export interface BankDetails {
  accountName: string;
  bankName: string;
  accountNumber: string;
}

export function bankDetails(store: Pick<StoreProfile, 'bankAccountName' | 'bankName' | 'bankAccountNumber'>): BankDetails {
  return {
    accountName: store.bankAccountName?.trim() || SEYLAT_BANK_ACCOUNT.accountName,
    bankName: store.bankName?.trim() || SEYLAT_BANK_ACCOUNT.bankName,
    accountNumber: store.bankAccountNumber?.replace(/\s+/g, '') || SEYLAT_BANK_ACCOUNT.accountNumber,
  };
}
