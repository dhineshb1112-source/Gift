import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { ApiErrorBanner, GiftCardTable } from "../components/gift-card-ui";
import { authenticate } from "../shopify.server";
import {
  getGiftCardPage,
  toUserFacingShopifyError,
  type GiftCardStatusFilter,
} from "../services/gift-cards.server";

const statusFilters: GiftCardStatusFilter[] = [
  "all",
  "active",
  "disabled",
  "expired",
  "redeemed",
];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);
  const search = (url.searchParams.get("q") ?? "").slice(0, 120);
  const requestedStatus = url.searchParams.get("status") ?? "all";
  const status = statusFilters.includes(requestedStatus as GiftCardStatusFilter)
    ? (requestedStatus as GiftCardStatusFilter)
    : "all";

  try {
    const page = await getGiftCardPage(admin, {
      search,
      status,
      after: url.searchParams.get("after"),
      before: url.searchParams.get("before"),
    });
    return { page, search, status, error: null };
  } catch (error) {
    return {
      page: null,
      search,
      status,
      error: toUserFacingShopifyError(error),
    };
  }
};

export default function GiftCardsPage() {
  const { page, search, status, error } = useLoaderData<typeof loader>();

  return (
    <s-page heading="Gift Cards">
      <main className="admin-page">
        <div className="admin-page__intro">
          <s-paragraph>
            Search and review Shopify gift cards. Codes are always shown in masked form.
          </s-paragraph>
        </div>

        <div className="admin-page__actions">
          <s-button onClick={() => window.location.reload()}>
            <s-icon type="refresh" /> Refresh
          </s-button>
        </div>

        <s-section>
          <form method="get" action="/app/gift-cards" className="admin-filter-form">
            <label className="admin-filter-form__field">
              Search gift cards
              <input
                type="search"
                name="q"
                defaultValue={search}
                maxLength={120}
                placeholder="Code, last four characters, or recipient name"
              />
            </label>
            <label className="admin-filter-form__field">
              Status
              <select name="status" defaultValue={status}>
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="disabled">Disabled</option>
                <option value="expired">Expired</option>
                <option value="redeemed">Fully redeemed</option>
              </select>
            </label>
            <s-button type="submit" variant="primary">
              <s-icon type="search" size="small" /> Search
            </s-button>
          </form>
        </s-section>

        {error ? <ApiErrorBanner message={error} /> : null}

        {page ? (
          <s-section>
            <div className="admin-section-heading">
              <s-heading>Gift card results</s-heading>
              <span className="admin-muted">
                {page.cards.length} card{page.cards.length === 1 ? "" : "s"} on this page
              </span>
            </div>
            <GiftCardTable cards={page.cards} />
            <div className="admin-pagination">
              {page.pageInfo.hasPreviousPage && page.pageInfo.startCursor ? (
                <s-link
                  href={paginationHref(
                    "before",
                    page.pageInfo.startCursor,
                    search,
                    status,
                  )}
                >
                  Previous
                </s-link>
              ) : (
                <span />
              )}
              {page.pageInfo.hasNextPage && page.pageInfo.endCursor ? (
                <s-link
                  href={paginationHref(
                    "after",
                    page.pageInfo.endCursor,
                    search,
                    status,
                  )}
                >
                  Next
                </s-link>
              ) : null}
            </div>
          </s-section>
        ) : null}
      </main>
    </s-page>
  );
}

function paginationHref(
  direction: "after" | "before",
  cursor: string,
  search: string,
  status: GiftCardStatusFilter,
): string {
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (status !== "all") params.set("status", status);
  params.set(direction, cursor);
  return `/app/gift-cards?${params.toString()}`;
}

export const headers: HeadersFunction = (headersArgs) =>
  boundary.headers(headersArgs);
