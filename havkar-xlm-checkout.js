/*
 * Shared browser caller for server-side XLM checkout (Testnet or Mainnet).
 * Fiat buttons stay in place. This file never marks an order paid locally.
 * Mainnet quotes only succeed when server env gates + destination are set.
 */
(function (root) {
  const EARLIER_CHECK_DELAYS_MS = [0, 1500, 4000];
  const SENT_CHECK_DELAYS_MS = [0, 2000, 4000];
  const START_DELAYS_MS = [0, 1500, 4000];
  const VERIFY_DELAYS_MS = [0, 1500, 3000, 6000];

  /* English text is the key into the site's language packs. The translations
     are in havkar-xlm-checkout-i18n.js. */
  const NOT_STARTED =
    "The XLM payment could not be started. Nothing was sent. Check your connection and press the same button again.";
  const NEEDS_SUPPORT =
    "Your earlier XLM payment was found, but it could not be matched to the order automatically. Do not pay again. Contact HAVKAR support with this transaction hash: {tx}";
  const TESTNET_REFUSED =
    "XLM payments are not open yet, and Testnet payments are not accepted here.";
  const MESSAGES = {
    EARLIER_PAYMENT_CHECK_UNAVAILABLE:
      "Your earlier XLM payment could not be checked yet, so no new payment was requested. If you already paid, do not pay again. Check your connection and try again in a moment.",
    PAYMENT_SENT_UNCONFIRMED:
      "Your XLM payment was signed and may already be sent, but it is not confirmed yet. Do not pay again from another wallet. Press the same button again in a minute and HAVKAR will look for this payment first. Transaction: {tx}",
    PAYMENT_STARTED:
      "An XLM payment for this item was already started on another device or in another tab. Do not pay again. HAVKAR is looking for it. Wait up to 5 minutes, then press the button again.",
    EARLIER_QUOTE_CLOSING:
      "Your XLM quote for this item is about to expire. If you already sent the payment, do not pay again. Otherwise try again in about a minute.",
    EARLIER_QUOTE_CHANGED:
      "Your earlier XLM quote for this item is still open, but its payment details have changed. If you already sent the payment, do not pay again. Otherwise try again after the earlier quote has expired.",
    EARLIER_PAYMENT_LATE: NEEDS_SUPPORT,
    EARLIER_PAYMENT_NOT_ACCEPTED: NEEDS_SUPPORT,
    QUOTE_UNREACHABLE: NOT_STARTED,
    QUOTE_NOT_STORED: NOT_STARTED,
    PAYMENT_NOT_STARTED: NOT_STARTED,
    STELLAR_TESTNET_REFUSED: TESTNET_REFUSED
  };

  /** Translates through the site's language system; {name} is filled in after. */
  function text(english, values) {
    const i18n = root.HAVKAR_I18N;
    const translated =
      i18n && typeof i18n.t === "function" ? i18n.t(english) : english;

    return String(translated || english).replace(/\{(\w+)\}/g, function (all, name) {
      return values && values[name] != null ? String(values[name]) : all;
    });
  }

  function failed(code, extra) {
    return {
      ok: false,
      result: {
        ok: false,
        paid: false,
        order_paid: false,
        code: code,
        error: MESSAGES[code],
        ...(extra || {})
      }
    };
  }

  function wait(ms) {
    return ms > 0
      ? new Promise(function (resolve) {
          setTimeout(resolve, ms);
        })
      : Promise.resolve();
  }

  function describe(result) {
    if (!result) {
      return "XLM checkout returned no result. Nothing was marked paid.";
    }

    if (result.order_paid === true && result.earlier_payment_found === true) {
      return text(
        "Your earlier XLM payment was found and confirmed. You do not need to pay again."
      );
    }

    if (result.late_payment === true) {
      return text(NEEDS_SUPPORT, { tx: result.tx_hash });
    }

    if (Object.prototype.hasOwnProperty.call(MESSAGES, result.code)) {
      return text(MESSAGES[result.code], { tx: result.tx_hash });
    }

    if (result.code === "STELLAR_MAINNET_DISABLED") {
      return "Stellar Mainnet payments are disabled until owner authorization gates are live. No payment was requested.";
    }

    if (
      result.code === "CRYPTO_GEO_RESTRICTED" ||
      result.code === "CRYPTO_GEO_UNCERTAIN"
    ) {
      return (
        result.error ||
        "XLM checkout is unavailable in this location under HAVKAR crypto geo policy. Other features remain available."
      );
    }

    if (result.code === "STELLAR_MAINNET_LIVE_COLLECTION_OFF") {
      return "Stellar Mainnet customer collection is armed but not live until Owner final approval. No payment was requested.";
    }

    if (result.code === "MERCHANT_RECEIVE_KEY_REQUIRED") {
      return "This seller has not registered a Stellar receive address yet. Live XLM checkout stays blocked. Nothing was marked paid.";
    }

    if (result.settlement === "pending") {
      return "Horizon has not confirmed this transaction yet. The order stays unpaid. Retry verify after the ledger includes it.";
    }

    if (result.settlement === "failed") {
      return "The Stellar transaction was not successful. Nothing was marked paid.";
    }

    const networkLabel =
      result.network === "mainnet" ? "Mainnet" : "Testnet";

    if (result.settlement === "refunded") {
      return "Horizon verified the refund on " + networkLabel +
        ". The order is no longer paid.";
    }

    if (result.order_paid === true && result.settlement === "settled") {
      return result.idempotent
        ? "This " + networkLabel + " payment was already verified."
        : "Horizon verified the " + networkLabel +
          " payment. The quote is settled.";
    }

    if (result.payable === true && result.order_paid === false) {
      const fees = result.fees || {};
      const buyerPaysEur =
        fees.buyerPays != null ? String(fees.buyerPays) + " EUR" : "listed EUR";
      return (
        "Unpaid " +
        networkLabel +
        " quote. Buyer pays " +
        buyerPaysEur +
        " ≈ " +
        result.amount_xlm +
        " native XLM (rate " +
        result.eur_per_xlm +
        " EUR/XLM) to " +
        result.destination +
        " with text memo " +
        result.memo +
        ". Network fee " +
        (result.network_fee_xlm || "0.00001") +
        " XLM is separate. The order stays unpaid until Horizon verification."
      );
    }

    return result.error ? text(result.error) : "XLM payment was not settled.";
  }

  async function post(body, accessToken) {
    const response = await fetch("/api/create-event-checkout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + accessToken
      },
      body: JSON.stringify(body)
    });
    let result = null;

    try {
      result = await response.json();
    } catch (error) {
      result = null;
    }

    return {
      ok: response.ok && result && result.ok === true,
      response: response,
      result: result
    };
  }

  async function resolvePreferredNetwork() {
    try {
      const response = await fetch("/api/payment-activation-status", {
        method: "GET",
        headers: { Accept: "application/json" }
      });
      const body = await response.json();
      if (
        body &&
        body.ok === true &&
        body.stellar &&
        body.stellar.mainnet_customer_live === true
      ) {
        return "mainnet";
      }
      if (body && body.stellar && body.stellar.testnet_customer_allowed === false) {
        return "mainnet";
      }
    } catch (error) {
      // Fall through to Testnet when status is unavailable.
    }

    return "testnet";
  }

  async function describeNetworkAvailability() {
    try {
      const response = await fetch("/api/payment-activation-status", {
        method: "GET",
        headers: { Accept: "application/json" }
      });
      const body = await response.json();
      if (!body || body.ok !== true || !body.stellar) {
        return {
          preferred: "testnet",
          buttonLabel: "Pay with XLM (Stellar Testnet)",
          note: "Stellar quotes use Testnet until Mainnet live collection is Owner-approved."
        };
      }

      if (body.stellar.mainnet_customer_live === true) {
        return {
          preferred: "mainnet",
          buttonLabel: "Pay with XLM (Stellar Mainnet)",
          note:
            "Mainnet customer collection is live. Confirm amount, destination, memo, and fees before signing in your wallet. HAVKAR never asks for a recovery phrase."
        };
      }

      if (body.stellar.testnet_customer_allowed === false) {
        return {
          preferred: "mainnet",
          buttonLabel: "Pay with XLM (Stellar Mainnet)",
          note: text(TESTNET_REFUSED)
        };
      }

      if (body.stellar.mainnet_ready === true) {
        return {
          preferred: "testnet",
          buttonLabel: "Pay with XLM (Stellar Testnet)",
          note:
            "Mainnet infrastructure is armed, but customer live collection stays off until Owner final approval. Current quotes use Testnet only."
        };
      }

      return {
        preferred: "testnet",
        buttonLabel: "Pay with XLM (Stellar Testnet)",
        note: "Stellar Mainnet collection is not live. Quotes and settlement use Testnet only."
      };
    } catch (error) {
      return {
        preferred: "testnet",
        buttonLabel: "Pay with XLM (Stellar Testnet)",
        note: "Network status unavailable. Defaulting to Stellar Testnet."
      };
    }
  }

  function walletNetworkMatches(preferred) {
    const network =
      typeof root.havkarGetStellarNetwork === "function"
        ? root.havkarGetStellarNetwork()
        : null;

    if (!network) {
      return false;
    }

    if (preferred === "mainnet") {
      return (
        network.id === "PUBLIC" &&
        network.paymentsEnabled === true &&
        String(network.horizon || "").indexOf("horizon.stellar.org") !== -1
      );
    }

    return (
      network.id === "TESTNET" &&
      String(network.horizon || "").indexOf("horizon-testnet.stellar.org") !== -1
    );
  }

  async function quote(options) {
    const input = options || {};
    const key = String(
      input.idempotencyKey || ("hv" + Date.now().toString(36) + "quote")
    );
    const network =
      input.network || (await resolvePreferredNetwork());

    try {
      return await post(
        {
          payment_method: "xlm",
          action: "quote",
          flow: input.flow,
          price: input.price,
          network: network,
          idempotency_key: key,
          subject_id: input.subjectId || null,
          signed_tx_hash: signedPaymentHash(),
          acknowledged_tx: input.acknowledgedTx || null
        },
        input.accessToken
      );
    } catch (error) {
      return failed("QUOTE_UNREACHABLE");
    }
  }

  async function verify(options) {
    const input = options || {};

    return post(
      {
        payment_method: "xlm",
        action: input.action === "refund" ? "refund" : "verify",
        intent_id: input.intentId,
        tx_hash: input.txHash,
        refund_tx_hash: input.txHash,
        network: input.network || undefined
      },
      input.accessToken
    );
  }

  /**
   * Asks the server whether an earlier payment for this item already arrived.
   * Returns null only when the server checked and found none. Otherwise the
   * result is either the settled order or the reason not to pay again yet.
   *
   * A ticket buyer who was shown an earlier paid ticket and wants one more
   * passes its transaction as acknowledgedTx.
   */
  async function findEarlierPayment(options) {
    const input = options || {};

    if (!input.flow || !input.subjectId || !input.accessToken) {
      return null;
    }

    const network = input.network || (await resolvePreferredNetwork());
    let last = null;

    for (const delay of EARLIER_CHECK_DELAYS_MS) {
      await wait(delay);

      try {
        last = await post(
          {
            payment_method: "xlm",
            action: "recover",
            flow: input.flow,
            subject_id: input.subjectId,
            network: network,
            signed_tx_hash: signedPaymentHash(),
            acknowledged_tx: input.acknowledgedTx || null
          },
          input.accessToken
        );
      } catch (error) {
        last = null;
        continue;
      }

      if (last.result && last.result.order_paid === true) {
        return last;
      }

      if (last.ok) {
        return null;
      }

      /* The other device's payment usually lands within seconds. */
      if (
        last.result &&
        last.response.status < 500 &&
        last.result.code !== "PAYMENT_STARTED"
      ) {
        return last;
      }
    }

    if (last && last.result && last.result.code) {
      return last;
    }

    return failed("EARLIER_PAYMENT_CHECK_UNAVAILABLE");
  }

  function sentUnconfirmed(quoteResult, txHash) {
    return failed("PAYMENT_SENT_UNCONFIRMED", {
      settlement: "pending",
      intent_id: quoteResult.intent_id,
      network: quoteResult.network,
      tx_hash: txHash
    });
  }

  /**
   * The signed payment this browser still holds, of one quote when a memo is
   * given. The wallet keeps it until the ledger has answered for it.
   */
  function signedPaymentHash(memo) {
    const pending =
      typeof root.havkarReadPendingPayment === "function"
        ? root.havkarReadPendingPayment()
        : null;

    return pending && pending.hash && (!memo || pending.memo === memo)
      ? String(pending.hash).toLowerCase()
      : null;
  }

  /**
   * Asks the server for the right to send a signed payment. The wallet sends
   * nothing unless this resolves, so of two devices only one sends.
   */
  async function startPayment(input, quoteResult, signed) {
    let answer = null;

    for (const delay of START_DELAYS_MS) {
      await wait(delay);

      try {
        answer = await post(
          {
            payment_method: "xlm",
            action: "start",
            intent_id: quoteResult.intent_id,
            network: quoteResult.network,
            signed_tx_hash: signed.hash,
            max_time: signed.maxTime,
            acknowledged_tx: input.acknowledgedTx || null
          },
          input.accessToken
        );
      } catch (error) {
        answer = null;
        continue;
      }

      if (answer.ok && answer.result.started === true) {
        return;
      }

      if (answer.result && answer.response.status < 500) {
        break;
      }
    }

    const refused = Boolean(
      answer &&
        answer.result &&
        (answer.ok || answer.response.status < 500)
    );
    const stopped = new Error(NOT_STARTED);
    stopped.neverSent = refused;
    stopped.havkarOutcome = refused ? answer : failed("PAYMENT_NOT_STARTED");
    throw stopped;
  }

  async function recoverAfterWalletError(input, network, quoteResult, message) {
    const signedHash = signedPaymentHash(quoteResult.memo);
    const delays = signedHash ? SENT_CHECK_DELAYS_MS : [0];

    for (const delay of delays) {
      await wait(delay);
      const found = await findEarlierPayment({ ...input, network: network });

      if (found && found.result.order_paid === true) {
        return found;
      }

      if (found && !signedHash) {
        return found;
      }
    }

    if (signedHash) {
      return sentUnconfirmed(quoteResult, signedHash);
    }

    return {
      ok: false,
      result: {
        ok: false,
        paid: false,
        order_paid: false,
        intent_id: quoteResult.intent_id,
        network: quoteResult.network,
        error: message
      }
    };
  }

  async function verifyUntilAnswered(quoteResult, txHash, accessToken) {
    for (const delay of VERIFY_DELAYS_MS) {
      await wait(delay);

      try {
        const checked = await verify({
          intentId: quoteResult.intent_id,
          txHash: txHash,
          network: quoteResult.network,
          accessToken: accessToken
        });

        if (
          checked.result &&
          checked.response.status < 500 &&
          checked.result.settlement !== "pending"
        ) {
          return checked;
        }
      } catch (error) {
        /* The payment is already sent, so a lost answer is only asked again. */
      }
    }

    return sentUnconfirmed(quoteResult, txHash);
  }

  /**
   * Earlier payment check → quote → wallet signs → server lets it send →
   * wallet submits → server Horizon verify.
   * Never treats a local wallet success as paid without verify().
   */
  async function payAndVerify(options) {
    const input = options || {};
    const accessToken = String(input.accessToken || "");

    if (!accessToken) {
      return {
        ok: false,
        result: {
          ok: false,
          paid: false,
          order_paid: false,
          error: "Sign in before paying with XLM."
        }
      };
    }

    const preferred = input.network || (await resolvePreferredNetwork());
    const earlier = await findEarlierPayment({ ...input, network: preferred });

    if (earlier) {
      return earlier;
    }

    if (typeof root.havkarSignAndSubmitStellarPayment !== "function") {
      return {
        ok: false,
        result: {
          ok: false,
          paid: false,
          order_paid: false,
          error: "Stellar wallet kit is not loaded."
        }
      };
    }

    if (!walletNetworkMatches(preferred)) {
      return {
        ok: false,
        result: {
          ok: false,
          paid: false,
          order_paid: false,
          error:
            preferred === "mainnet"
              ? "Switch the Stellar wallet to Mainnet (PUBLIC / horizon.stellar.org) before paying."
              : "Switch the Stellar wallet to Testnet before paying."
        }
      };
    }

    const quoted = await quote({
      ...input,
      network: preferred,
      accessToken: accessToken
    });

    if (!quoted.ok || !quoted.result || quoted.result.payable !== true) {
      return quoted;
    }

    stageWalletPayment(quoted.result);

    const resending = Boolean(signedPaymentHash(quoted.result.memo));
    const signRequest = {
      destination: quoted.result.destination,
      amount: quoted.result.amount_xlm,
      memo: quoted.result.memo,
      validUntil: quoted.result.expires_at,
      beforeSubmit: function (signed) {
        return startPayment(input, quoted.result, signed);
      }
    };

    if (
      quoted.result.settlement_model === "direct_split" &&
      Array.isArray(quoted.result.payments) &&
      quoted.result.payments.length >= 2
    ) {
      signRequest.payments = quoted.result.payments.map(function (entry) {
        return {
          destination: entry.destination,
          amount: entry.amount_xlm
        };
      });
    }

    let payment;

    try {
      payment = await root.havkarSignAndSubmitStellarPayment(signRequest);
    } catch (error) {
      const outcome = error && error.havkarOutcome;

      if (outcome && outcome.result.code === "PAYMENT_STARTED") {
        return (
          (await findEarlierPayment({ ...input, network: preferred })) || outcome
        );
      }

      /* A payment signed earlier may have been sent then, so it is looked for. */
      if (outcome && !(resending && outcome.result.order_paid !== true)) {
        return outcome;
      }

      return recoverAfterWalletError(
        input,
        preferred,
        quoted.result,
        (error && error.message) || NOT_STARTED
      );
    }

    const txHash = String(
      (payment && (payment.hash || payment.txHash || payment.id)) || ""
    )
      .trim()
      .toLowerCase();

    if (!/^[a-f0-9]{64}$/.test(txHash)) {
      return recoverAfterWalletError(
        input,
        preferred,
        quoted.result,
        (payment && payment.error) ||
          "Wallet did not return a transaction hash. Nothing was marked paid."
      );
    }

    return verifyUntilAnswered(quoted.result, txHash, accessToken);
  }

  function stageWalletPayment(quoteResult) {
    if (!quoteResult || quoteResult.payable !== true || !quoteResult.destination) {
      return false;
    }

    try {
      sessionStorage.setItem("havkar_stellar_pending_payment", JSON.stringify({
        network: quoteResult.network === "mainnet" ? "PUBLIC" : "TESTNET",
        intentId: quoteResult.intent_id || null,
        settlement_model: quoteResult.settlement_model || "direct_split",
        destination: quoteResult.destination,
        amount: quoteResult.amount_xlm,
        memo: quoteResult.memo,
        asset: "native",
        payments: Array.isArray(quoteResult.payments) ? quoteResult.payments : null,
        merchant_destination: quoteResult.merchant_destination || null,
        platform_destination: quoteResult.platform_destination || null,
        merchant_amount_xlm: quoteResult.merchant_amount_xlm || null,
        platform_fee_xlm: quoteResult.platform_fee_xlm || null,
        createdAt: Date.now()
      }));
      return true;
    } catch (error) {
      return false;
    }
  }

  root.HAVKAR_XLM = {
    quote: quote,
    verify: verify,
    findEarlierPayment: findEarlierPayment,
    payAndVerify: payAndVerify,
    describe: describe,
    text: text,
    stageWalletPayment: stageWalletPayment,
    resolvePreferredNetwork: resolvePreferredNetwork,
    describeNetworkAvailability: describeNetworkAvailability
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
