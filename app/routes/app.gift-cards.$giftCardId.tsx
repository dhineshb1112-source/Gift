import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import {
  ApiErrorBanner,
  formatDate,
  formatMoney,
  GiftCardStatusBadge,
  TransactionTable,
} from "../components/gift-card-ui";
import { authenticate } from "../shopify.server";
import {
  getGiftCardDetail,
  toUserFacingShopifyError,
} from "../services/gift-cards.server";

const giftCardIdPattern = /^gid:\/\/shopify\/GiftCard\/[0-9]+$/;

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const id = params.giftCardId ?? "";

  if (!giftCardIdPattern.test(id)) {
    return { detail: null, error: null, notFound: true };
  }

  try {
    const after = new URL(request.url).searchParams.get("after");
    const detail = await getGiftCardDetail(admin, id, after);
    return { detail, error: null, notFound: !detail };
  } catch (error) {
    return {
      detail: null,
      error: toUserFacingShopifyError(error),
      notFound: false,
    };
  }
};

export default function GiftCardDetailsPage() {
  const { detail, error, notFound } = useLoaderData<typeof loader>();

  return (
    <s-page heading="Gift Card Details">
      <main className="admin-page">
        <div className="admin-page__actions">
          <s-link href="/app/gift-cards">
            <s-icon type="arrow-left" size="small" /> Back to Gift Cards
          </s-link>
        </div>

        {error ? <ApiErrorBanner message={error} /> : null}

        {notFound ? (
          <s-section>
            <div className="admin-empty-state">
              <s-icon type="gift-card" size="base" />
              <s-heading>Gift card not found</s-heading>
              <s-paragraph>
                Shopify did not return a gift card for this identifier.
              </s-paragraph>
            </div>
          </s-section>
        ) : null}

        {detail ? (
          <>
            <s-section>
              <div className="admin-section-heading">
                <div>
                  <s-heading>{detail.card.maskedCode}</s-heading>
                  <div className="admin-muted">Gift card code shown in masked form</div>
                </div>
                <GiftCardStatusBadge card={detail.card} />
              </div>
              <div className="admin-detail-grid">
                <DetailCard
                  label="Initial value"
                  value={formatMoney(
                    detail.card.initialValue.amount,
                    detail.card.initialValue.currencyCode,
                  )}
                />
                <DetailCard
                  label="Current balance"
                  value={formatMoney(
                    detail.card.balance.amount,
                    detail.card.balance.currencyCode,
                  )}
                />
                <DetailCard label="Recipient" value={detail.card.recipientName || "Not available"} />
                <DetailCard label="Created" value={formatDate(detail.card.createdAt)} />
                <DetailCard label="Expiration date" value={formatDate(detail.card.expiresOn)} />
                <DetailCard
                  label="Disabled at"
                  value={formatDate(detail.card.deactivatedAt)}
                />
              </div>
            </s-section>

            <s-section>
              <div className="admin-section-heading">
                <s-heading>Transaction History</s-heading>
                <span className="admin-muted">
                  Shopify gift card transactions for this card
                </span>
              </div>
              <TransactionTable
                rows={detail.transactions.map((transaction) => ({
                  cardId: detail.card.id,
                  maskedCode: detail.card.maskedCode,
                  transaction,
                }))}
              />
              {detail.pageInfo.hasNextPage && detail.pageInfo.endCursor ? (
                <div className="admin-pagination">
                  <span />
                  <s-link href={`?after=${encodeURIComponent(detail.pageInfo.endCursor)}`}>
                    Next transactions
                  </s-link>
                </div>
              ) : null}
            </s-section>
          </>
        ) : null}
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
