import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Link, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { ApiErrorBanner, formatGiftCardCount, formatMoney, GiftCardTable } from "../components/gift-card-ui";
import { authenticate } from "../shopify.server";
import {
  getDashboardData,
  toUserFacingShopifyError,
  type DashboardData,
} from "../services/gift-cards.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  try {
    return { dashboard: await getDashboardData(admin), error: null };
  } catch (error) {
    return {
      dashboard: null as DashboardData | null,
      error: toUserFacingShopifyError(error),
    };
  }
};

export default function DashboardPage() {
  const { dashboard, error } = useLoaderData<typeof loader>();

  return (
    <s-page heading="Dashboard">
      <main className="admin-page">
        <div className="admin-page__intro">
          <s-paragraph>Manage and monitor your store&apos;s gift cards.</s-paragraph>
        </div>

        <div className="admin-page__actions">
          <s-button onClick={() => window.location.reload()}>
            <s-icon type="refresh" /> Refresh
          </s-button>
        </div>

        {error ? <ApiErrorBanner message={error} /> : null}

        {dashboard ? (
          <>
            <div className="admin-metrics-grid" aria-label="Gift card statistics">
              <MetricCard
                label="Total Gift Cards"
                value={formatGiftCardCount(
                  dashboard.total.count,
                  dashboard.total.precision,
                )}
                footnote="All gift cards issued by Shopify"
                icon="gift-card"
              />
              <MetricCard
                label="Active Gift Cards"
                value={formatGiftCardCount(
                  dashboard.active.count,
                  dashboard.active.precision,
                )}
                footnote="Cards Shopify reports as enabled"
                icon="check-circle"
              />
              <MetricCard
                label="Disabled Gift Cards"
                value={formatGiftCardCount(
                  dashboard.disabled.count,
                  dashboard.disabled.precision,
                )}
                footnote="Cards Shopify reports as disabled"
                icon="disabled"
              />
              <MetricCard
                label="Outstanding Balance"
                value={formatBalanceTotals(
                  dashboard.outstandingByCurrency,
                  dashboard.shopCurrencyCode,
                )}
                footnote="Sum of current balances on enabled cards"
                icon="cash-dollar"
              />
            </div>

            <s-section>
              <div className="admin-section-heading">
                <s-heading>Gift Card Management</s-heading>
                <div className="admin-link-actions">
                  <s-link href="/app/gift-cards">View All Gift Cards</s-link>
                  <s-link href="/app/gift-cards">
                    <s-icon type="search" size="small" /> Search Gift Cards
                  </s-link>
                  <s-link href="/app/transactions">Transaction History</s-link>
                </div>
              </div>
            </s-section>

            <s-section>
              <div className="admin-section-heading">
                <s-heading>Recently Issued Gift Cards</s-heading>
                <s-link href="/app/gift-cards">View complete list</s-link>
              </div>
              <div className="admin-muted">
                Showing the 10 most recently created cards returned by Shopify.
                Card codes are masked.
              </div>
              <GiftCardTable cards={dashboard.recentCards} />
            </s-section>
          </>
        ) : null}
      </main>
    </s-page>
  );
}

function MetricCard({
  label,
  value,
  footnote,
  icon,
}: {
  label: string;
  value: string;
  footnote: string;
  icon: "gift-card" | "check-circle" | "disabled" | "cash-dollar";
}) {
  return (
    <section className="admin-metric-card" aria-label={label}>
      <div className="admin-metric-card__top">
        <span>{label}</span>
        <span className="admin-metric-card__icon">
          <s-icon type={icon} size="base" />
        </span>
      </div>
      <strong className="admin-metric-card__value">{value}</strong>
      <span className="admin-metric-card__footnote">{footnote}</span>
    </section>
  );
}

function formatBalanceTotals(
  totals: Array<{ amount: string; currencyCode: string }>,
  shopCurrencyCode: string,
): string {
  if (totals.length === 0) return formatMoney("0", shopCurrencyCode);
  return totals
    .map(({ amount, currencyCode }) => formatMoney(amount, currencyCode))
    .join(" · ");
}

export const headers: HeadersFunction = (headersArgs) =>
  boundary.headers(headersArgs);
