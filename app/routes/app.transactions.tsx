import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import {
  ApiErrorBanner,
  GiftCardTransactionTable,
} from "../components/gift-card-ui";
import { authenticate } from "../shopify.server";
import {
  getGiftCardTransactionsForSearch,
  toUserFacingShopifyError,
  type CursorPageInfo,
  type GiftCardTransactionSearchRow,
} from "../services/gift-cards.server";

const EMPTY_PAGE_INFO: CursorPageInfo = {
  hasNextPage: false,
  hasPreviousPage: false,
  startCursor: null,
  endCursor: null,
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);
  const search = (url.searchParams.get("q") ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, 120);
  const after = url.searchParams.get("after");

  if (!search) {
    return {
      rows: [] as GiftCardTransactionSearchRow[],
      pageInfo: EMPTY_PAGE_INFO,
      search,
      error: null,
    };
  }

  if (search.length < 2) {
    return {
      rows: [] as GiftCardTransactionSearchRow[],
      pageInfo: EMPTY_PAGE_INFO,
      search,
      error: "Enter at least two characters to search gift cards.",
    };
  }

  try {
    const results = await getGiftCardTransactionsForSearch(
      admin,
      search,
      after,
    );
    return { ...results, search, error: null };
  } catch (error) {
    return {
      rows: [] as GiftCardTransactionSearchRow[],
      pageInfo: EMPTY_PAGE_INFO,
      search,
      error: toUserFacingShopifyError(error),
    };
  }
};

export default function TransactionsPage() {
  const { rows, pageInfo, search, error } = useLoaderData<typeof loader>();

  return (
    <s-page heading="Transactions">
      <main className="admin-page">
        <div className="admin-page__intro">
          <s-paragraph>
            Search for a gift card to review its Shopify transaction history.
          </s-paragraph>
        </div>

        <s-section>
          <form method="get" action="/app/transactions" className="admin-filter-form">
            <label className="admin-filter-form__field">
              Gift card or recipient search
              <input
                type="search"
                name="q"
                defaultValue={search}
                maxLength={120}
                placeholder="Gift card code, last four characters, or recipient name"
              />
            </label>
            <div className="admin-filter-form__help">
              Shopify exposes transactions on each gift card rather than as a
              single shop-wide list. Search a card to view its activity.
            </div>
            <s-button type="submit" variant="primary">
              <s-icon type="search" size="small" /> Search
            </s-button>
          </form>
        </s-section>

        {error && search.length >= 2 ? <ApiErrorBanner message={error} /> : null}
        {error && search.length < 2 ? (
          <s-banner heading="Search needs more detail" tone="warning">
            <s-paragraph>{error}</s-paragraph>
          </s-banner>
        ) : null}

        <s-section>
          <div className="admin-section-heading">
            <s-heading>
              {search ? "Transactions for matching gift cards" : "Transaction History"}
            </s-heading>
            {search ? (
              <span className="admin-muted">
                Showing up to 10 recent transactions per matching card
              </span>
            ) : null}
          </div>

          {!search ? (
            <div className="admin-empty-state">
              <s-icon type="receipt" size="base" />
              <s-heading>Search a gift card to view transactions</s-heading>
              <s-paragraph>
                Shopify returns transaction history through each individual gift
                card. Search by code, its last four characters, or recipient name.
              </s-paragraph>
            </div>
          ) : (
            <GiftCardTransactionTable rows={rows} />
          )}

          {search && pageInfo.hasNextPage && pageInfo.endCursor ? (
            <div className="admin-pagination">
              <span />
              <s-link href={nextPageHref(search, pageInfo.endCursor)}>
                More matching gift cards
              </s-link>
            </div>
          ) : null}
        </s-section>
      </main>
    </s-page>
  );
}

function nextPageHref(search: string, cursor: string): string {
  const params = new URLSearchParams({
    q: search,
    after: cursor,
  });
  return `/app/transactions?${params.toString()}`;
}

export const headers: HeadersFunction = (headersArgs) =>
  boundary.headers(headersArgs);
