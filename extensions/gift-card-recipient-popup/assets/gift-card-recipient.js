(() => {
  const root = document.getElementById("dgm-gift-card-recipient");
  if (!root || root.dataset.initialized === "true") return;

  let variants;
  try {
    variants = new Map(
      JSON.parse(root.dataset.variants || "[]").map((variant) => [
        String(variant.id),
        variant,
      ]),
    );
  } catch {
    return;
  }
  if (!variants.size) return;

  root.dataset.initialized = "true";
  const dialog = root.querySelector(".dgm-dialog");
  const recipientForm = root.querySelector(".dgm-recipient-form");
  const status = root.querySelector(".dgm-status");
  const selection = root.querySelector(".dgm-selection");
  const submitButton = root.querySelector(".dgm-submit");
  const closeButton = root.querySelector(".dgm-dialog__close");
  const viewCartButton = root.querySelector(".dgm-view-cart");
  const sendOnInput = root.querySelector("#dgm-send-on");
  const recipientNameInput = root.querySelector("#dgm-recipient-name");
  const recipientEmailInput = root.querySelector("#dgm-recipient-email");
  const senderNameInput = root.querySelector("#dgm-sender-name");
  const messageInput = root.querySelector("#dgm-message");
  let pending = null;
  let busy = false;
  let added = false;

  if (
    !dialog ||
    !recipientForm ||
    !status ||
    !selection ||
    !submitButton ||
    !sendOnInput
  ) {
    return;
  }

  const localDateString = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };
  const today = new Date();
  const maxDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 90);
  sendOnInput.min = localDateString(today);
  sendOnInput.max = localDateString(maxDate);

  const getFormVariant = (form) => {
    const data = new FormData(form);
    const id = String(data.get("id") || "");
    return variants.has(id) ? variants.get(id) : null;
  };

  const findGiftCardForm = (form) => {
    if (!(form instanceof HTMLFormElement)) return null;
    const action = new URL(form.action, window.location.href);
    if (!/(^|\/)cart\/add(?:\.js)?\/?$/.test(action.pathname)) return null;
    return getFormVariant(form) ? form : null;
  };

  const setStatus = (message, kind = "") => {
    status.textContent = message;
    status.dataset.kind = kind;
  };

  const openDialog = (form, submitter) => {
    const variant = getFormVariant(form);
    if (!variant) return;
    pending = { form, submitter, variantId: String(variant.id) };
    added = false;
    selection.textContent = `Selected gift card: ${variant.formattedPrice}`;
    setStatus("");
    viewCartButton.hidden = true;
    submitButton.hidden = false;
    submitButton.disabled = false;
    submitButton.textContent = "Add gift card to cart";
    if (!dialog.open) dialog.showModal();
    recipientNameInput.focus();
  };

  const markGiftCardForm = (form) => {
    if (!findGiftCardForm(form)) return;
    form.classList.add("dgm-gift-card-form");
  };

  document.querySelectorAll('form[action*="/cart/add"]').forEach(markGiftCardForm);

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches('form[action*="/cart/add"]')) markGiftCardForm(node);
        node.querySelectorAll?.('form[action*="/cart/add"]').forEach(markGiftCardForm);
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener(
    "submit",
    (event) => {
      const form = findGiftCardForm(event.target);
      if (!form) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      markGiftCardForm(form);
      openDialog(form, event.submitter || null);
    },
    true,
  );

  document.addEventListener(
    "click",
    (event) => {
      const button = event.target instanceof Element
        ? event.target.closest(".shopify-payment-button")
        : null;
      if (!button) return;
      const form = button.closest('form[action*="/cart/add"]');
      if (!form || !findGiftCardForm(form)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      openDialog(form, null);
    },
    true,
  );

  closeButton?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  viewCartButton.addEventListener("click", () => {
    const cartRoot = window.Shopify?.routes?.root || "/";
    const cartPath = `${cartRoot.endsWith("/") ? cartRoot : `${cartRoot}/`}cart`;
    window.location.assign(cartPath);
  });

  recipientForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || added || !pending) return;

    recipientForm.reportValidity();
    if (!recipientForm.checkValidity()) return;

    const recipientName = recipientNameInput.value.trim();
    const recipientEmail = recipientEmailInput.value.trim();
    const senderName = senderNameInput.value.trim();
    const sendOn = sendOnInput.value;
    if (!recipientName || !recipientEmail || !senderName) {
      setStatus("Enter the recipient name, a valid recipient email, and your name.", "error");
      return;
    }
    if (sendOn && (sendOn < sendOnInput.min || sendOn > sendOnInput.max)) {
      setStatus("Choose a delivery date from today through the next 90 days.", "error");
      sendOnInput.focus();
      return;
    }

    const currentVariant = getFormVariant(pending.form);
    if (!currentVariant) {
      setStatus("Select one of the available gift card amounts and try again.", "error");
      return;
    }
    if (String(currentVariant.id) !== pending.variantId) {
      pending.variantId = String(currentVariant.id);
      selection.textContent = `Selected gift card: ${currentVariant.formattedPrice}`;
      setStatus("The selected amount changed. Please confirm the details again.", "error");
      return;
    }

    busy = true;
    submitButton.disabled = true;
    submitButton.textContent = "Adding gift card…";
    setStatus("Adding your gift card to the cart…");

    try {
      const data = new FormData(pending.form);
      data.set("id", pending.variantId);
      data.set("properties[Recipient email]", recipientEmail);
      data.set("properties[Recipient name]", recipientName);
      const message = messageInput.value.trim();
      if (message) data.set("properties[Message]", message);
      else data.delete("properties[Message]");
      data.set("properties[Sender name]", senderName);
      data.set("properties[__shopify_send_gift_card_to_recipient]", "true");
      data.set("properties[__shopify_offset]", String(new Date().getTimezoneOffset()));
      if (sendOn) data.set("properties[Send on]", sendOn);
      else data.delete("properties[Send on]");

      const addUrl = new URL(pending.form.action, window.location.href);
      if (!addUrl.pathname.endsWith(".js")) addUrl.pathname += ".js";
      const response = await fetch(addUrl, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: data,
        credentials: "same-origin",
      });

      if (!response.ok) {
        let message = root.dataset.errorGeneric || "We couldn't add this gift card. Please try again.";
        try {
          const result = await response.json();
          if (typeof result.description === "string" && result.description.length < 300) {
            message = result.description;
          }
        } catch {
          // Keep the generic storefront-safe message when the response isn't JSON.
        }
        throw new Error(message);
      }

      await response.json();
      added = true;
      setStatus("Your gift card is in the cart. Shopify will send it to the recipient after purchase.", "success");
      submitButton.hidden = true;
      viewCartButton.hidden = false;
      viewCartButton.focus();
    } catch (error) {
      added = false;
      setStatus(
        error instanceof Error
          ? error.message
          : root.dataset.errorGeneric || "We couldn't add this gift card. Please try again.",
        "error",
      );
      submitButton.disabled = false;
      submitButton.textContent = "Add gift card to cart";
    } finally {
      busy = false;
    }
  });
})();
