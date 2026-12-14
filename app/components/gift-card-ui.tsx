import { Link } from "react-router";
import {
  type GiftCardRecord,
  type GiftCardTransactionRecord,
  type GiftCardTransactionSearchRow,
} from "../services/gift-cards.server";
import {
  getGiftCardStatus,
  type GiftCardStatus,
} from "../utils/gift-card-status";

const statusStyle = {
  Active: { tone: "success", icon: "check-circle" },
  Disabled: { tone: "critical", icon: "disabled" },
  Expired: { tone: "warning", icon: "calendar" },
  "Fully redeemed": { tone: "neutral", icon: "gift-card" },
} satisfies Record<
  GiftCardStatus,
  {
    tone: "success" | "critical" | "warning" | "neutral";
    icon: "check-circle" | "disabled" | "calendar" | "gift-card";
  }
>;

export function formatMoney(amount: string, currencyCode: string): string {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount)) return `${amount} ${currencyCode}`;

  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currencyCode,
    }).format(numericAmount);
  } catch {
    return `${numericAmount.toFixed(2)} ${currencyCode}`;
  }
}

export function formatGiftCardCount(count: number, precision: string): string {
  const value = count.toLocaleString();
  return precision === "EXACT" ? value : `${value}+`;
}

export function formatDate(value: string | null): string {
  if (!value) return "Not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(value.includes("T") ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(date);
}

export function GiftCardStatusBadge({
  card,
}: {
  card: Pick<
    GiftCardRecord,
    "enabled" | "deactivatedAt" | "expiresOn" | "balance"
  >;
}) {
  const status = getGiftCardStatus(card);
  const style = statusStyle[status];

  return (
    <s-badge tone={style.tone}>
      <s-icon type={style.icon} size="small" /> {status}
    </s-badge>
  );
}

export function ApiErrorBanner({ message }: { message: string }) {
  return (
    <s-banner heading="Shopify data is unavailable" tone="critical">
      <s-paragraph>{message}</s-paragraph>
    </s-banner>
  );
}

export function GiftCardTable({
  cards,
}: {
  cards: GiftCardRecord[];
}) {
  if (cards.length === 0) {
    return (
      <div className="admin-empty-state">
        <s-icon type="gift-card" size="base" />
        <s-heading>No gift cards found</s-heading>
        <s-paragraph>Try a different search or status filter.</s-paragraph>
      </div>
    );
  }

  return (
    <div className="admin-table-wrapper">
      <s-table variant="auto">
        <s-table-header-row>
          <s-table-header listSlot="primary">Gift card</s-table-header>
          <s-table-header listSlot="labeled">Initial value</s-table-header>
          <s-table-header listSlot="labeled">Current balance</s-table-header>
          <s-table-header listSlot="labeled">Recipient</s-table-header>
          <s-table-header listSlot="labeled">Status</s-table-header>
          <s-table-header listSlot="labeled">Created</s-table-header>
        </s-table-header-row>
        <s-table-body>
          {cards.map((card) => (
            <s-table-row key={card.id}>
              <s-table-cell>
                <Link
                  className="gift-card-code-link"
                  to={`/app/gift-cards/${encodeURIComponent(card.id)}`}
                >
                  {card.maskedCode}
                </Link>
              </s-table-cell>
              <s-table-cell>
                {formatMoney(card.initialValue.amount, card.initialValue.currencyCode)}
              </s-table-cell>
              <s-table-cell>
                {formatMoney(card.balance.amount, card.balance.currencyCode)}
              </s-table-cell>
              <s-table-cell>{card.recipientName || "Not available"}</s-table-cell>
              <s-table-cell>
                <GiftCardStatusBadge card={card} />
              </s-table-cell>
              <s-table-cell>{formatDate(card.createdAt)}</s-table-cell>
            </s-table-row>
          ))}
        </s-table-body>
      </s-table>
    </div>
  );
}

export function GiftCardTransactionTable({
  rows,
}: {
  rows: GiftCardTransactionSearchRow[];
}) {
  if (rows.length === 0) {
    return (
      <div className="admin-empty-state">
      <s-icon type="receipt" size="base" />
        <s-heading>No transactions to show</s-heading>
        <s-paragraph>
          Search for a gift card to view its transaction history.
        </s-paragraph>
      </div>
    );
  }

  return (
    <TransactionTable rows={rows} />
  );
}

export function TransactionTable({
  rows,
}: {
  rows: Array<{
    cardId: string;
    maskedCode: string;
    transaction: GiftCardTransactionRecord;
  }>;
}) {
  if (rows.length === 0) {
    return (
      <div className="admin-empty-state">
      <s-icon type="receipt" size="base" />
        <s-heading>No transaction history</s-heading>
        <s-paragraph>This gift card has no recorded transactions.</s-paragraph>
      </div>
    );
  }

  return (
    <div className="admin-table-wrapper">
      <s-table variant="auto">
        <s-table-header-row>
          <s-table-header listSlot="primary">Gift card</s-table-header>
          <s-table-header listSlot="labeled">Type</s-table-header>
          <s-table-header listSlot="labeled">Amount</s-table-header>
          <s-table-header listSlot="labeled">Date</s-table-header>
        </s-table-header-row>
        <s-table-body>
          {rows.map(({ cardId, maskedCode, transaction }) => (
            <s-table-row key={transaction.id}>
              <s-table-cell>
                <Link
                  className="gift-card-code-link"
                  to={`/app/gift-cards/${encodeURIComponent(cardId)}`}
                >
                  {maskedCode}
                </Link>
              </s-table-cell>
              <s-table-cell>{transactionTypeLabel(transaction.type)}</s-table-cell>
              <s-table-cell>
                {formatMoney(transaction.amount.amount, transaction.amount.currencyCode)}
              </s-table-cell>
              <s-table-cell>{formatDate(transaction.processedAt)}</s-table-cell>
            </s-table-row>
          ))}
        </s-table-body>
      </s-table>
    </div>
  );
}

function transactionTypeLabel(type: string): string {
  switch (type) {
    case "GiftCardCreditTransaction":
      return "Credit";
    case "GiftCardDebitTransaction":
      return "Redemption";
    case "GiftCardCashOutTransaction":
      return "Cash out";
    default:
      return "Transaction";
  }
}
