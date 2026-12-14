import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import type { GiftCardStatus } from "../utils/gift-card-status";

export const GIFT_CARD_PRODUCT_HANDLE = "diva-catwalk-gift-card";

const GIFT_CARD_PAGE_SIZE = 50;
const BALANCE_PAGE_SIZE = 250;
const TRANSACTIONS_PER_CARD = 10;

export type { GiftCardStatus } from "../utils/gift-card-status";

export interface ShopifyMoney {
  amount: string;
  currencyCode: string;
}

export interface GiftCardRecord {
  id: string;
  maskedCode: string;
  enabled: boolean;
  deactivatedAt: string | null;
  expiresOn: string | null;
  createdAt: string;
  initialValue: ShopifyMoney;
  balance: ShopifyMoney;
  recipientName: string | null;
}

export interface GiftCardTransactionRecord {
  id: string;
  type: string;
  processedAt: string;
  amount: ShopifyMoney;
}

export interface CursorPageInfo {
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  startCursor: string | null;
  endCursor: string | null;
}

export interface GiftCardListPage {
  cards: GiftCardRecord[];
  pageInfo: CursorPageInfo;
}

export interface GiftCardDetail {
  card: GiftCardRecord;
  transactions: GiftCardTransactionRecord[];
  pageInfo: CursorPageInfo;
}

export interface GiftCardTransactionSearchRow {
  cardId: string;
  maskedCode: string;
  transaction: GiftCardTransactionRecord;
}

export interface GiftCardCount {
  count: number;
  precision: string;
}

export interface DashboardData {
  total: GiftCardCount;
  active: GiftCardCount;
  disabled: GiftCardCount;
  outstandingByCurrency: Array<{ amount: string; currencyCode: string }>;
  shopCurrencyCode: string;
  recentCards: GiftCardRecord[];
}

interface GraphqlPayload<T> {
  data?: T;
  errors?: Array<{ message?: string }>;
}

class ShopifyAdminDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShopifyAdminDataError";
  }
}

const GENERIC_API_ERROR =
  "Shopify could not load this gift card data. Refresh the page and try again.";
const PERMISSION_API_ERROR =
  "Shopify denied access to this gift card data. Confirm the app has its existing gift card read permissions approved for this store.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getPrivateErrorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (isRecord(error) && typeof error.message === "string") return error.message;
  return "";
}

function publicApiError(error: unknown): ShopifyAdminDataError {
  const message = getPrivateErrorText(error);
  return new ShopifyAdminDataError(
    /access denied|not authorized|permission|scope/i.test(message)
      ? PERMISSION_API_ERROR
      : GENERIC_API_ERROR,
  );
}

export function toUserFacingShopifyError(error: unknown): string {
  return error instanceof ShopifyAdminDataError
    ? error.message
    : GENERIC_API_ERROR;
}

async function runAdminQuery<T>(
  admin: AdminApiContext,
  query: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  try {
    const response = await admin.graphql(
      query,
      variables ? { variables } : undefined,
    );
    const payload = (await response.json()) as GraphqlPayload<T>;
    const errorMessages = (payload.errors ?? [])
      .map((error) => error.message ?? "")
      .join(" ");

    if (!response.ok || errorMessages || !payload.data) {
      throw publicApiError(errorMessages);
    }

    return payload.data;
  } catch (error) {
    if (error instanceof ShopifyAdminDataError) throw error;
    throw publicApiError(error);
  }
}

interface RawGiftCard {
  id: string;
  maskedCode: string;
  enabled: boolean;
  deactivatedAt: string | null;
  expiresOn: string | null;
  createdAt: string;
  initialValue: ShopifyMoney;
  balance: ShopifyMoney;
  recipientAttributes?: { preferredName: string | null } | null;
}

interface RawTransaction {
  id: string;
  __typename: string;
  processedAt: string;
  amount: ShopifyMoney;
}

interface RawPageInfo {
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  startCursor: string | null;
  endCursor: string | null;
}

function toGiftCard(card: RawGiftCard): GiftCardRecord {
  return {
    id: card.id,
    // Query Shopify's maskedCode field only. The full gift card code is never
    // requested, returned to the browser, or written to logs.
    maskedCode: card.maskedCode,
    enabled: card.enabled,
    deactivatedAt: card.deactivatedAt,
    expiresOn: card.expiresOn,
    createdAt: card.createdAt,
    initialValue: card.initialValue,
    balance: card.balance,
    recipientName: card.recipientAttributes?.preferredName ?? null,
  };
}

function toTransaction(transaction: RawTransaction): GiftCardTransactionRecord {
  return {
    id: transaction.id,
    type: transaction.__typename,
    processedAt: transaction.processedAt,
    amount: transaction.amount,
  };
}

function toPageInfo(pageInfo: RawPageInfo): CursorPageInfo {
  return {
    hasNextPage: pageInfo.hasNextPage,
    hasPreviousPage: pageInfo.hasPreviousPage,
    startCursor: pageInfo.startCursor,
    endCursor: pageInfo.endCursor,
  };
}

const DASHBOARD_QUERY = `#graphql
  query DivaGiftCardDashboard {
    shop {
      currencyCode
    }
    total: giftCardsCount(limit: null) {
      count
      precision
    }
    active: giftCardsCount(query: "status:enabled", limit: null) {
      count
      precision
    }
    disabled: giftCardsCount(query: "status:disabled", limit: null) {
      count
      precision
    }
    balances: giftCards(first: 250, query: "status:enabled") {
      edges {
        node {
          balance {
            amount
            currencyCode
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
    recent: giftCards(first: 10, sortKey: CREATED_AT, reverse: true) {
      edges {
        node {
          id
          maskedCode
          enabled
          deactivatedAt
          expiresOn
          createdAt
          initialValue {
            amount
            currencyCode
          }
          balance {
            amount
            currencyCode
          }
          recipientAttributes {
            preferredName
          }
        }
      }
    }
  }
`;

const OUTSTANDING_BALANCE_PAGE_QUERY = `#graphql
  query DivaGiftCardOutstandingBalances($after: String) {
    giftCards(first: 250, after: $after, query: "status:enabled") {
      edges {
        node {
          balance {
            amount
            currencyCode
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

interface BalancePageData {
  giftCards: {
    edges: Array<{ node: { balance: ShopifyMoney } }>;
    pageInfo: Pick<RawPageInfo, "hasNextPage" | "endCursor">;
  };
}

interface DashboardQueryData {
  shop: { currencyCode: string };
  total: GiftCardCount;
  active: GiftCardCount;
  disabled: GiftCardCount;
  balances: BalancePageData["giftCards"];
  recent: { edges: Array<{ node: RawGiftCard }> };
}

export async function getDashboardData(
  admin: AdminApiContext,
): Promise<DashboardData> {
  const data = await runAdminQuery<DashboardQueryData>(admin, DASHBOARD_QUERY);
  const totals = new Map<string, number>();

  const addBalances = (edges: Array<{ node: { balance: ShopifyMoney } }>) => {
    for (const { node } of edges) {
      const amount = Number(node.balance.amount);
      if (!Number.isFinite(amount)) throw publicApiError("Invalid money value");
      const current = totals.get(node.balance.currencyCode) ?? 0;
      totals.set(node.balance.currencyCode, current + amount);
    }
  };

  addBalances(data.balances.edges);
  let hasNextPage = data.balances.pageInfo.hasNextPage;
  let cursor = data.balances.pageInfo.endCursor;

  while (hasNextPage) {
    if (!cursor) throw publicApiError("Missing Shopify pagination cursor");
    const page = await runAdminQuery<BalancePageData>(
      admin,
      OUTSTANDING_BALANCE_PAGE_QUERY,
      { after: cursor },
    );
    addBalances(page.giftCards.edges);
    hasNextPage = page.giftCards.pageInfo.hasNextPage;
    cursor = page.giftCards.pageInfo.endCursor;
  }

  return {
    total: data.total,
    active: data.active,
    disabled: data.disabled,
    outstandingByCurrency: Array.from(totals, ([currencyCode, amount]) => ({
      amount: amount.toString(),
      currencyCode,
    })).sort((left, right) => left.currencyCode.localeCompare(right.currencyCode)),
    shopCurrencyCode: data.shop.currencyCode,
    recentCards: data.recent.edges.map(({ node }) => toGiftCard(node)),
  };
}

const GIFT_CARD_PAGE_FORWARD_QUERY = `#graphql
  query DivaGiftCardsForward($first: Int!, $after: String, $query: String) {
    giftCards(
      first: $first
      after: $after
      query: $query
      sortKey: CREATED_AT
      reverse: true
    ) {
      edges {
        cursor
        node {
          id
          maskedCode
          enabled
          deactivatedAt
          expiresOn
          createdAt
          initialValue {
            amount
            currencyCode
          }
          balance {
            amount
            currencyCode
          }
          recipientAttributes {
            preferredName
          }
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
  }
`;

const GIFT_CARD_PAGE_BACKWARD_QUERY = `#graphql
  query DivaGiftCardsBackward($last: Int!, $before: String, $query: String) {
    giftCards(
      last: $last
      before: $before
      query: $query
      sortKey: CREATED_AT
      reverse: true
    ) {
      edges {
        cursor
        node {
          id
          maskedCode
          enabled
          deactivatedAt
          expiresOn
          createdAt
          initialValue {
            amount
            currencyCode
          }
          balance {
            amount
            currencyCode
          }
          recipientAttributes {
            preferredName
          }
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
  }
`;

interface RawGiftCardPage {
  giftCards: {
    edges: Array<{ cursor: string; node: RawGiftCard }>;
    pageInfo: RawPageInfo;
  };
}

export type GiftCardStatusFilter =
  | "all"
  | "active"
  | "disabled"
  | "expired"
  | "redeemed";

function getSearchQuery(
  search: string,
  status: GiftCardStatusFilter,
): string | null {
  const safeSearch = search
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 120);
  const terms: string[] = [];

  if (safeSearch) {
    terms.push(`"${safeSearch.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`);
  }

  const statusTerm: Record<Exclude<GiftCardStatusFilter, "all">, string> = {
    active: "status:enabled",
    disabled: "status:disabled",
    expired: "status:expired",
    redeemed: "status:enabled AND balance_status:empty",
  };

  if (status !== "all") terms.push(statusTerm[status]);
  return terms.length > 0 ? terms.join(" AND ") : null;
}

export async function getGiftCardPage(
  admin: AdminApiContext,
  options: {
    search: string;
    status: GiftCardStatusFilter;
    after: string | null;
    before: string | null;
  },
): Promise<GiftCardListPage> {
  const query = getSearchQuery(options.search, options.status);
  const isBackward = Boolean(options.before && !options.after);
  const data = isBackward
    ? await runAdminQuery<RawGiftCardPage>(
        admin,
        GIFT_CARD_PAGE_BACKWARD_QUERY,
        {
          last: GIFT_CARD_PAGE_SIZE,
          before: options.before,
          query,
        },
      )
    : await runAdminQuery<RawGiftCardPage>(
        admin,
        GIFT_CARD_PAGE_FORWARD_QUERY,
        {
          first: GIFT_CARD_PAGE_SIZE,
          after: options.after,
          query,
        },
      );

  return {
    cards: data.giftCards.edges.map(({ node }) => toGiftCard(node)),
    pageInfo: toPageInfo(data.giftCards.pageInfo),
  };
}

const GIFT_CARD_DETAIL_QUERY = `#graphql
  query DivaGiftCardDetails($id: ID!, $after: String) {
    giftCard(id: $id) {
      id
      maskedCode
      enabled
      deactivatedAt
      expiresOn
      createdAt
      initialValue {
        amount
        currencyCode
      }
      balance {
        amount
        currencyCode
      }
      recipientAttributes {
        preferredName
      }
      transactions(first: 25, after: $after, reverse: true) {
        edges {
          node {
            __typename
            id
            processedAt
            amount {
              amount
              currencyCode
            }
          }
        }
        pageInfo {
          hasNextPage
          hasPreviousPage
          startCursor
          endCursor
        }
      }
    }
  }
`;

interface RawGiftCardDetail extends RawGiftCard {
  transactions: {
    edges: Array<{ node: RawTransaction }>;
    pageInfo: RawPageInfo;
  };
}

export async function getGiftCardDetail(
  admin: AdminApiContext,
  id: string,
  after: string | null,
): Promise<GiftCardDetail | null> {
  const data = await runAdminQuery<{ giftCard: RawGiftCardDetail | null }>(
    admin,
    GIFT_CARD_DETAIL_QUERY,
    { id, after },
  );
  if (!data.giftCard) return null;

  return {
    card: toGiftCard(data.giftCard),
    transactions: data.giftCard.transactions.edges.map(({ node }) =>
      toTransaction(node),
    ),
    pageInfo: toPageInfo(data.giftCard.transactions.pageInfo),
  };
}

const TRANSACTION_SEARCH_QUERY = `#graphql
  query DivaGiftCardTransactions($first: Int!, $after: String, $query: String!) {
    giftCards(
      first: $first
      after: $after
      query: $query
      sortKey: CREATED_AT
      reverse: true
    ) {
      edges {
        node {
          id
          maskedCode
          transactions(first: 10, reverse: true) {
            edges {
              node {
                __typename
                id
                processedAt
                amount {
                  amount
                  currencyCode
                }
              }
            }
          }
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
  }
`;

interface RawTransactionSearchData {
  giftCards: {
    edges: Array<{
      node: {
        id: string;
        maskedCode: string;
        transactions: { edges: Array<{ node: RawTransaction }> };
      };
    }>;
    pageInfo: RawPageInfo;
  };
}

export async function getGiftCardTransactionsForSearch(
  admin: AdminApiContext,
  search: string,
  after: string | null,
): Promise<{ rows: GiftCardTransactionSearchRow[]; pageInfo: CursorPageInfo }> {
  const query = getSearchQuery(search, "all");
  if (!query) return { rows: [], pageInfo: emptyPageInfo() };

  const data = await runAdminQuery<RawTransactionSearchData>(
    admin,
    TRANSACTION_SEARCH_QUERY,
    { first: 25, after, query },
  );
  const rows = data.giftCards.edges.flatMap(({ node }) =>
    node.transactions.edges.map(({ node: transaction }) => ({
      cardId: node.id,
      maskedCode: node.maskedCode,
      transaction: toTransaction(transaction),
    })),
  );

  rows.sort(
    (left, right) =>
      Date.parse(right.transaction.processedAt) -
      Date.parse(left.transaction.processedAt),
  );

  return { rows, pageInfo: toPageInfo(data.giftCards.pageInfo) };
}

function emptyPageInfo(): CursorPageInfo {
  return {
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
    endCursor: null,
  };
}

export async function getShopIdentity(
  admin: AdminApiContext,
): Promise<{ name: string; currencyCode: string }> {
  const data = await runAdminQuery<{
    shop: { name: string; currencyCode: string };
  }>(
    admin,
    `#graphql
      query DivaGiftCardShopIdentity {
        shop {
          name
          currencyCode
        }
      }
    `,
  );
  return data.shop;
}
