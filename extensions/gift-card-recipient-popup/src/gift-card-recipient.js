(() => {
  const debugEnabled =
    new URLSearchParams(window.location.search).get("dgm_debug") === "1" ||
    window.Shopify?.designMode === true;
  const debug = (stage, details = {}) => {
    if (debugEnabled) console.info("[DGM Gift Card]", stage, details);
  };

  debug("script-loaded", { readyState: document.readyState });

  let contextLogged = false;
  let missingRootLogged = false;
  let observer;
  let observerTimeout;

  const initialize = () => {
    const context = document.getElementById("dgm-gift-card-recipient-config");
    if (!context) return false;

    const currentHandle = context.dataset.currentHandle || "";
    const configuredHandle = context.dataset.configuredHandle || "";
    const isNativeGiftCard = context.dataset.isNativeGiftCard === "true";
    const productMatches =
      isNativeGiftCard && currentHandle !== "" && currentHandle === configuredHandle;

    if (!contextLogged) {
      debug("liquid-target-check", {
        currentHandle,
        configuredHandle,
        isNativeGiftCard,
        productMatches,
      });
      contextLogged = true;
    }

    if (!productMatches) return true;

    const root = document.getElementById("dgm-gift-card-recipient");
    if (!root) {
      if (!missingRootLogged) {
        debug("target-matched-popup-root-missing");
        missingRootLogged = true;
      }
      return false;
    }

    if (observer) observer.disconnect();
    if (observerTimeout) window.clearTimeout(observerTimeout);
    mount(root);
    return true;
  };

  const start = () => {
    if (initialize()) return;

    observer = new MutationObserver(() => {
      if (initialize()) observer.disconnect();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    observerTimeout = window.setTimeout(() => {
      observer.disconnect();
      debug("embed-root-timeout", {
        contextFound: Boolean(document.getElementById("dgm-gift-card-recipient-config")),
      });
    }, 15000);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }

  function mount(root) {
    if (root.dataset.initialized === "true") return;

    let variants;
    try {
      variants = new Map(
        JSON.parse(root.dataset.variants || "[]").map((variant) => [
          String(variant.id),
          variant,
        ]),
      );
    } catch {
      debug("variant-data-invalid");
      return;
    }
    if (!variants.size) {
      debug("variant-data-empty");
      return;
    }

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
    const productId = root.dataset.productId || "";
    let pending = null;
    let busy = false;
    let added = false;

    if (
      !dialog ||
      !recipientForm ||
      !status ||
      !selection ||
      !submitButton ||
      !sendOnInput ||
      !recipientNameInput ||
      !recipientEmailInput ||
      !senderNameInput ||
      !messageInput ||
      !viewCartButton
    ) {
      debug("popup-markup-incomplete");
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

    const getSelectedVariant = (form) => {
      const pickers = document.querySelectorAll("variant-picker");
      const picker = Array.from(pickers).find((candidate) => {
        return !productId || candidate.dataset.productId === productId;
      });
      const pickerVariantId = picker?.selectedOption?.dataset?.variantId;

      if (pickerVariantId && variants.has(String(pickerVariantId))) {
        return { variant: variants.get(String(pickerVariantId)), source: "variant-picker" };
      }

      const formVariantId = String(new FormData(form).get("id") || "");
      if (variants.has(formVariantId)) {
        return { variant: variants.get(formVariantId), source: "form-id" };
      }

      return { variant: null, source: picker ? "variant-picker-unresolved" : "form-id-unresolved" };
    };

    const isCartAddForm = (form) => {
      if (!(form instanceof HTMLFormElement)) return false;
      try {
        const pathname = new URL(form.action, window.location.href).pathname;
        return /(^|\/)cart\/add(?:\.js)?\/?$/.test(pathname);
      } catch {
        return false;
      }
    };

    const getTargetForm = (form) => {
      if (!isCartAddForm(form)) return null;
      const formProductId = form.closest("product-form-component")?.dataset.productId;
      const selected = getSelectedVariant(form);
      const productMatches =
        (productId !== "" && formProductId === productId) || Boolean(selected.variant);

      if (!productMatches) return null;
      return { form, ...selected, productIdMatches: formProductId === productId };
    };

    const setStatus = (message, kind = "") => {
      status.textContent = message;
      status.dataset.kind = kind;
    };

    const markGiftCardForm = (form) => {
      const target = getTargetForm(form);
      if (!target) return false;
      form.classList.add("dgm-gift-card-form");
      return true;
    };

    const openDialog = (target, source) => {
      pending = {
        form: target.form,
        variantId: target.variant ? String(target.variant.id) : "",
      };
      added = false;
      if (target.variant) {
        selection.textContent = `Selected gift card: ${target.variant.formattedPrice}`;
        setStatus("");
      } else {
        selection.textContent = "Selected gift card amount could not be confirmed.";
        setStatus("Please select an available gift card amount, then try again.", "error");
      }
      submitButton.hidden = false;
      submitButton.disabled = !target.variant;
      submitButton.textContent = "Add gift card to cart";
      viewCartButton.hidden = true;
      debug("popup-opened", {
        source,
        variantMatched: Boolean(target.variant),
        variantSource: target.source,
        productIdMatched: target.productIdMatches,
      });
      if (!dialog.open) dialog.showModal();
      if (target.variant) recipientNameInput.focus();
    };

    const findMainProductForm = () => {
      const forms = document.querySelectorAll('form[action*="/cart/add"]');
      return Array.from(forms)
        .map(getTargetForm)
        .find((target) => target?.productIdMatches) || null;
    };

    const forms = document.querySelectorAll('form[action*="/cart/add"]');
    let matchedFormCount = 0;
    forms.forEach((form) => {
      if (markGiftCardForm(form)) matchedFormCount += 1;
    });
    debug("forms-scanned", { cartAddForms: forms.length, targetForms: matchedFormCount });
    if (matchedFormCount === 0) debug("no-target-cart-form-found");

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
      "click",
      (event) => {
        const button = event.target instanceof Element
          ? event.target.closest('button, input[type="submit"]')
          : null;
        if (!button) return;

        let target = button.form ? getTargetForm(button.form) : null;
        let source = "submit-button";
        if (!target) {
          const sticky = button.closest("sticky-add-to-cart");
          if (sticky && sticky.dataset.productId === productId) {
            target = findMainProductForm();
            source = "sticky-add-to-cart";
          }
        }
        if (!target) return;

        event.preventDefault();
        event.stopImmediatePropagation();
        markGiftCardForm(target.form);
        debug("add-click-intercepted", {
          source,
          variantMatched: Boolean(target.variant),
          variantSource: target.source,
          productIdMatched: target.productIdMatches,
        });
        openDialog(target, source);
      },
      true,
    );

    document.addEventListener(
      "submit",
      (event) => {
        const target = getTargetForm(event.target);
        if (!target) return;

        event.preventDefault();
        event.stopImmediatePropagation();
        markGiftCardForm(target.form);
        debug("form-submit-intercepted", {
          variantMatched: Boolean(target.variant),
          variantSource: target.source,
          productIdMatched: target.productIdMatches,
        });
        openDialog(target, "form-submit");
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

      const currentSelection = getSelectedVariant(pending.form);
      if (!currentSelection.variant) {
        setStatus("Select an available gift card amount, then try again.", "error");
        submitButton.disabled = true;
        return;
      }
      if (String(currentSelection.variant.id) !== pending.variantId) {
        pending.variantId = String(currentSelection.variant.id);
        selection.textContent = `Selected gift card: ${currentSelection.variant.formattedPrice}`;
        setStatus("The selected amount changed. Please confirm the details again.", "error");
        submitButton.disabled = false;
        debug("variant-changed-before-confirmation", { variantSource: currentSelection.source });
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

        const cartRoot = window.Shopify?.routes?.root || "/";
        const addUrl = new URL(`${cartRoot}cart/add.js`, window.location.origin);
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
          debug("cart-add-failed", { status: response.status });
          throw new Error(message);
        }

        await response.json();
        added = true;
        debug("cart-add-succeeded");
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

    debug("popup-initialized", { variantCount: variants.size, productIdPresent: productId !== "" });
  }
})();
