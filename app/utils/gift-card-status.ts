export type GiftCardStatus =
  | "Active"
  | "Disabled"
  | "Expired"
  | "Fully redeemed";

export interface GiftCardStatusFields {
  enabled: boolean;
  deactivatedAt: string | null;
  expiresOn: string | null;
  balance: { amount: string };
}

export function getGiftCardStatus(
  card: GiftCardStatusFields,
  today = new Date().toISOString().slice(0, 10),
): GiftCardStatus {
  if (card.deactivatedAt) return "Disabled";
  if (card.expiresOn && card.expiresOn < today) return "Expired";
  if (!card.enabled) return "Disabled";
  if (Number(card.balance.amount) === 0) return "Fully redeemed";
  return "Active";
}
