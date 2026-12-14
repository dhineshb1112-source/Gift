import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { ApiErrorBanner } from "../components/gift-card-ui";
import { apiVersion, authenticate } from "../shopify.server";
import {
  GIFT_CARD_PRODUCT_HANDLE,
  getShopIdentity,
  toUserFacingShopifyError,
} from "../services/gift-cards.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);

  try {
    const shop = await getShopIdentity(admin);
    return {
      shopName: shop.name,
      shopDomain: session.shop,
      appName: "Diva Gift Card Manager",
      apiVersion,
      giftCardProductHandle: GIFT_CARD_PRODUCT_HANDLE,
      error: null,
    };
  } catch (error) {
    return {
      shopName: null,
      shopDomain: session.shop,
      appName: "Diva Gift Card Manager",
      apiVersion,
      giftCardProductHandle: GIFT_CARD_PRODUCT_HANDLE,
      error: toUserFacingShopifyError(error),
    };
  }
};

export default function SettingsPage() {
  const data = useLoaderData<typeof loader>();

  return (
    <s-page heading="Settings">
      <main className="admin-page">
        <div className="admin-page__intro">
          <s-paragraph>Store and application information.</s-paragraph>
        </div>

        {data.error ? <ApiErrorBanner message={data.error} /> : null}

        <s-section>
          <s-heading>Store</s-heading>
          <div className="admin-detail-grid">
            <DetailCard label="Store name" value={data.shopName || "Unavailable"} />
            <DetailCard label="Store domain" value={data.shopDomain} />
          </div>
        </s-section>

        <s-section>
          <s-heading>Application</s-heading>
          <div className="admin-detail-grid">
            <DetailCard label="App name" value={data.appName} />
            <DetailCard label="Admin API version" value={data.apiVersion} />
            <DetailCard
              label="Gift card product handle"
              value={data.giftCardProductHandle}
            />
          </div>
          <div className="admin-note">
            Gift card balances and transactions are read from Shopify&apos;s native
            gift card resources. This app does not maintain a separate balance.
          </div>
        </s-section>
      </main>
    </s-page>
  );
}

function DetailCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="admin-detail-card">
      <span className="admin-detail-card__label">{label}</span>
      <strong className="admin-detail-card__value">{value}</strong>
    </div>
  );
}

export const headers: HeadersFunction = (headersArgs) =>
  boundary.headers(headersArgs);
