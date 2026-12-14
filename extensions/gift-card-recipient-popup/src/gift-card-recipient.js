(() => {
  const debugEnabled =
    new URLSearchParams(window.location.search).get("dgm_debug") === "1" ||
    window.Shopify?.designMode === true;
  const debug = (stage, details = {}) => {
    if (debugEnabled) console.info("[DGM Gift Card]", stage, details);
  };

  const initialize = () => {
    const config = document.getElementById("dgm-gift-card-recipient-config");
    if (!config) return false;

    const currentHandle = config.dataset.currentHandle || "";
    const configuredHandle = config.dataset.configuredHandle || "";
    const isNativeGiftCard = config.dataset.isNativeGiftCard === "true";
    if (
      !isNativeGiftCard ||
      currentHandle !== "diva-catwalk-gift-card" ||
      currentHandle !== configuredHandle
    ) {
      debug("product-not-targeted", {
        currentHandle,
        configuredHandle,
        isNativeGiftCard,
      });
      return true;
    }

    const root = document.getElementById("dgm-gift-card-recipient");
    if (!root) return false;
    if (root.dataset.initialized === "true") return true;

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
      return true;
    }
    if (!variants.size) {
      debug("variant-data-empty");
      return true;
    }

    const dialog = root.querySelector(".dgm-dialog");
    const slot = root.querySelector(".dgm-recipient-fields-slot");
    const senderName = root.querySelector("#dgm-sender-name");
    const selection = root.querySelector(".dgm-selection");
    const status = root.querySelector(".dgm-status");
    const continueButton = root.querySelector(".dgm-submit");
    const cancelButton = root.querySelector(".dgm-cancel");
    if (
      !dialog ||
      !slot ||
      !senderName ||
      !selection ||
      !status ||
      !continueButton ||
      !cancelButton
    ) {
      debug("popup-markup-incomplete");
      return true;
    }

    const isCartAddForm = (form) => {
      if (!(form instanceof HTMLFormElement)) return false;
      try {
        const pathname = new URL(form.action, window.location.href).pathname;
        return /(^|\/)cart\/add(?:\.js)?\/?$/.test(pathname);
      } catch {
        return false;
      }
    };

    const getSelectedVariant = (form) => {
      const formVariantId = String(new FormData(form).get("id") || "");
      return variants.has(formVariantId) ? variants.get(formVariantId) : null;
    };

    const getTarget = (form) => {
      if (!isCartAddForm(form)) return null;
      const component = form.closest("product-form-component, product-form");
      const componentProductId = component?.dataset.productId || "";
      const variant = getSelectedVariant(form);
      if (componentProductId !== root.dataset.productId && !variant)
        return null;
      return {
        form,
        component,
        variant,
        productIdMatched: componentProductId === root.dataset.productId,
      };
    };

    const recipientElementFor = (form) => {
      const email = form.querySelector('[name="properties[Recipient email]"]');
      return (
        email?.closest("recipient-form") ||
        email?.closest(".recipient-form") ||
        null
      );
    };

    const setStatus = (message, kind = "") => {
      status.textContent = message;
      status.dataset.kind = kind;
    };

    let pending = null;
    let allowedNativeSubmit = null;

    const configureNativeRecipientForm = (form) => {
      const recipient = recipientElementFor(form);
      const email = recipient?.querySelector(
        '[name="properties[Recipient email]"]',
      );
      const name = recipient?.querySelector(
        '[name="properties[Recipient name]"]',
      );
      const checkbox = recipient?.querySelector(
        'input[type="checkbox"][name="properties[__shopify_send_gift_card_to_recipient]"]',
      );
      if (!recipient || !email || !name || !checkbox) return null;

      email.type = "email";
      email.required = true;
      email.setAttribute("aria-required", "true");
      name.required = true;
      name.setAttribute("aria-required", "true");

      const message = recipient.querySelector('[name="properties[Message]"]');
      if (message) {
        message.required = false;
        message.removeAttribute("aria-required");
        if (!message.maxLength || message.maxLength < 200)
          message.maxLength = 200;
      }

      // Keep Dawn's native elements in place for recipient-form.js, but remove all
      // scheduled-delivery fields from the submitted line item properties.
      const sendOn = recipient.querySelector('[name="properties[Send on]"]');
      if (sendOn) {
        sendOn.value = "";
        sendOn.removeAttribute("name");
        sendOn.type = "hidden";
        sendOn
          .closest(".recipient-fields__field, .field--send-on")
          ?.setAttribute("hidden", "");
        sendOn.closest(".form__message")?.setAttribute("hidden", "");
      }
      const offset = recipient.querySelector(
        '[name="properties[__shopify_offset]"]',
      );
      if (offset) {
        offset.value = "";
        offset.removeAttribute("name");
      }

      const checkboxLabel = checkbox.id
        ? recipient.querySelector(`label[for="${CSS.escape(checkbox.id)}"]`)
        : checkbox.closest("label");
      const hiddenControl = recipient.querySelector(
        'input[type="hidden"][name="properties[__shopify_send_gift_card_to_recipient]"]',
      );
      checkbox.classList.add("dgm-native-checkbox-hidden");
      checkboxLabel?.classList.add("dgm-native-checkbox-hidden");
      checkbox.value = "true";

      // Moving the native component inside the dialog keeps every recipient field
      // inside the original product form and preserves Shopify's form handler.
      if (!form.id) form.id = `dgm-product-form-${root.dataset.productId}`;
      form.classList.add("dgm-gift-card-form");
      form
        .closest("product-form-component, product-form")
        ?.classList.add("dgm-gift-card-form");
      senderName.setAttribute("form", form.id);
      form.append(dialog);
      slot.append(recipient);

      if (!checkbox.checked) {
        checkbox.checked = true;
        checkbox.dispatchEvent(new Event("change", { bubbles: true }));
      }
      checkbox.disabled = false;
      if (hiddenControl) hiddenControl.disabled = true;
      [email, name, message].filter(Boolean).forEach((field) => {
        field.disabled = false;
      });
      return { recipient, email, name, checkbox };
    };

    const findTargetForms = () =>
      Array.from(document.querySelectorAll('form[action*="/cart/add"]'))
        .map(getTarget)
        .filter(Boolean);

    const openPopup = (target, submitter, source) => {
      const native = configureNativeRecipientForm(target.form);
      if (!native) {
        setStatus(
          "The native gift card recipient form could not be found. Please refresh and try again.",
          "error",
        );
        debug("native-recipient-form-missing", { source });
        return;
      }
      pending = {
        ...target,
        submitter,
        native,
        variantId: target.variant ? String(target.variant.id) : "",
      };
      selection.textContent = target.variant
        ? `Selected gift card: ${target.variant.formattedPrice}`
        : "Selected gift card amount could not be confirmed.";
      setStatus("");
      if (!dialog.open) dialog.showModal();
      native.email.focus();
      debug("popup-opened", {
        source,
        variantMatched: Boolean(target.variant),
        productIdMatched: target.productIdMatched,
      });
    };

    document.addEventListener(
      "click",
      (event) => {
        const button =
          event.target instanceof Element
            ? event.target.closest('button, input[type="submit"]')
            : null;
        if (!button) return;

        let target = button.form ? getTarget(button.form) : null;
        let source = "submit-button";
        if (!target) {
          const sticky = button.closest("sticky-add-to-cart");
          if (sticky && sticky.dataset.productId === root.dataset.productId) {
            target =
              findTargetForms().find(
                (candidate) => candidate.productIdMatched,
              ) || null;
            source = "sticky-add-to-cart";
          }
        }
        if (!target) return;

        event.preventDefault();
        event.stopImmediatePropagation();
        openPopup(target, button, source);
      },
      true,
    );

    document.addEventListener(
      "submit",
      (event) => {
        const form = event.target;
        if (form === allowedNativeSubmit) {
          allowedNativeSubmit = null;
          return;
        }
        const target = getTarget(form);
        if (!target) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        openPopup(target, null, "form-submit");
      },
      true,
    );

    continueButton.addEventListener("click", () => {
      if (!pending) return;
      const { form, submitter, native, variantId } = pending;
      const senderValid = senderName.reportValidity();
      const emailValid = native.email.reportValidity();
      const recipientNameValid = native.name.reportValidity();
      if (!senderValid || !emailValid || !recipientNameValid) return;

      const selected = getSelectedVariant(form);
      if (!selected) {
        setStatus(
          "Select an available gift card amount, then try again.",
          "error",
        );
        return;
      }
      if (String(selected.id) !== variantId) {
        pending.variantId = String(selected.id);
        selection.textContent = `Selected gift card: ${selected.formattedPrice}`;
        setStatus(
          "The selected amount changed. Review it, then continue again.",
          "error",
        );
        return;
      }

      native.checkbox.checked = true;
      native.checkbox.disabled = false;
      native.checkbox.dispatchEvent(new Event("change", { bubbles: true }));
      allowedNativeSubmit = form;
      pending = null;
      dialog.close();
      try {
        if (
          submitter instanceof HTMLElement &&
          submitter.form === form &&
          submitter.type === "submit"
        ) {
          form.requestSubmit(submitter);
        } else {
          form.requestSubmit();
        }
        if (allowedNativeSubmit === form) allowedNativeSubmit = null;
        debug("native-product-submit-requested");
      } catch {
        allowedNativeSubmit = null;
        setStatus(
          "The gift card could not be submitted. Refresh the page and try again.",
          "error",
        );
        dialog.showModal();
      }
    });

    cancelButton.addEventListener("click", () => {
      pending = null;
      dialog.close();
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        pending = null;
        dialog.close();
      }
    });

    const markTargetForms = () => {
      const forms = findTargetForms();
      forms.forEach(({ form, component }) => {
        form.classList.add("dgm-gift-card-form");
        component?.classList.add("dgm-gift-card-form");
      });
      return forms;
    };
    const initialForms = markTargetForms();
    const formObserver = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches('form[action*="/cart/add"]')) {
            const target = getTarget(node);
            target?.form.classList.add("dgm-gift-card-form");
            target?.component?.classList.add("dgm-gift-card-form");
          }
          node
            .querySelectorAll?.('form[action*="/cart/add"]')
            .forEach((form) => {
              const target = getTarget(form);
              target?.form.classList.add("dgm-gift-card-form");
              target?.component?.classList.add("dgm-gift-card-form");
            });
        }
      }
    });
    formObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    debug("popup-initialized", {
      targetForms: initialForms.length,
      variantCount: variants.size,
    });
    root.dataset.initialized = "true";
    return true;
  };

  const start = () => {
    if (initialize()) return;
    const observer = new MutationObserver(() => {
      if (initialize()) observer.disconnect();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    window.setTimeout(() => observer.disconnect(), 15000);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
