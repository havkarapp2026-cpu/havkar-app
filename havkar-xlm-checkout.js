/*
 * Shared browser caller for server-side XLM checkout (Testnet or Mainnet).
 * Fiat buttons stay in place. This file never marks an order paid locally.
 * Mainnet quotes only succeed when server env gates + destination are set.
 */
(function (root) {
  /* The server keeps one open quote per buyer and item for these flows. */
  const PROTECTED_FLOWS = ["marketplace", "services", "jobs_listing"];
  const EARLIER_CHECK_DELAYS_MS = [0, 1500, 4000];
  const SENT_CHECK_DELAYS_MS = [0, 2000, 4000];
  const VERIFY_DELAYS_MS = [0, 1500, 3000, 6000];

  function wait(ms) {
    return ms > 0
      ? new Promise(function (resolve) {
          setTimeout(resolve, ms);
        })
      : Promise.resolve();
  }

  function isProtected(flow) {
    return PROTECTED_FLOWS.indexOf(String(flow || "")) !== -1;
  }

  function describe(result) {
    if (!result) {
      return "XLM checkout returned no result. Nothing was marked paid.";
    }

    if (result.order_paid === true && result.earlier_payment_found === true) {
      return "Your earlier XLM payment was found and confirmed. You do not need to pay again.";
    }

    if (result.code === "PAYMENT_SENT_UNCONFIRMED") {
      return result.error;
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

    return result.error || "XLM payment was not settled.";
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
          note:
            "XLM payments are not open yet, and Testnet payments are not accepted here."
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
          subject_id: input.subjectId || null
        },
        input.accessToken
      );
    } catch (error) {
      return {
        ok: false,
        result: {
          ok: false,
          paid: false,
          order_paid: false,
          code: "QUOTE_UNREACHABLE",
          error:
            "HAVKAR could not be reached for an XLM quote. Nothing was sent. Check your connection and try again."
        }
      };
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
   */
  async function findEarlierPayment(options) {
    const input = options || {};

    if (!isProtected(input.flow) || !input.subjectId || !input.accessToken) {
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
            network: network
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

      if (last.result && last.response.status < 500) {
        return last;
      }
    }

    if (last && last.result && last.result.code) {
      return last;
    }

    return {
      ok: false,
      result: {
        ok: false,
        paid: false,
        order_paid: false,
        code: "EARLIER_PAYMENT_CHECK_UNAVAILABLE",
        error:
          "HAVKAR could not be reached to check for an earlier XLM payment, so no new payment was requested. If you already paid, do not pay again. Check your connection and try again."
      }
    };
  }

  function sentUnconfirmed(quoteResult, txHash) {
    return {
      ok: false,
      result: {
        ok: false,
        paid: false,
        order_paid: false,
        code: "PAYMENT_SENT_UNCONFIRMED",
        settlement: "pending",
        intent_id: quoteResult.intent_id,
        network: quoteResult.network,
        tx_hash: txHash,
        error:
          "Your XLM payment was signed and may already be sent, but it is not confirmed yet. Do not pay again from another wallet. Press the same button again in a minute and HAVKAR will look for this payment first. Transaction: " +
          txHash
      }
    };
  }

  /** The wallet keeps a signed payment until the ledger has answered for it. */
  function signedPaymentHash(quoteResult) {
    const pending =
      typeof root.havkarReadPendingPayment === "function"
        ? root.havkarReadPendingPayment()
        : null;

    return pending && pending.memo === quoteResult.memo && pending.hash
      ? String(pending.hash).toLowerCase()
      : null;
  }

  async function recoverAfterWalletError(input, network, quoteResult, message) {
    const signedHash = signedPaymentHash(quoteResult);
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
   * Quote → wallet sign/submit → server Horizon verify.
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

    const guarded = isProtected(input.flow);
    const preferred = input.network || (await resolvePreferredNetwork());

    if (guarded) {
      const earlier = await findEarlierPayment({ ...input, network: preferred });

      if (earlier) {
        return earlier;
      }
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

    const signRequest = {
      destination: quoted.result.destination,
      amount: quoted.result.amount_xlm,
      memo: quoted.result.memo,
      validUntil: quoted.result.expires_at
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
      if (!guarded) {
        throw error;
      }

      return recoverAfterWalletError(
        input,
        preferred,
        quoted.result,
        (error && error.message) || "The wallet did not send the payment."
      );
    }

    const txHash = String(
      (payment && (payment.hash || payment.txHash || payment.id)) || ""
    )
      .trim()
      .toLowerCase();

    if (!/^[a-f0-9]{64}$/.test(txHash)) {
      if (guarded) {
        return recoverAfterWalletError(
          input,
          preferred,
          quoted.result,
          (payment && payment.error) ||
            "Wallet did not return a transaction hash. Nothing was marked paid."
        );
      }

      return {
        ok: false,
        result: {
          ok: false,
          paid: false,
          order_paid: false,
          intent_id: quoted.result.intent_id,
          network: quoted.result.network,
          error:
            (payment && payment.error) ||
            "Wallet did not return a transaction hash. Nothing was marked paid."
        }
      };
    }

    if (guarded) {
      return verifyUntilAnswered(quoted.result, txHash, accessToken);
    }

    return verify({
      intentId: quoted.result.intent_id,
      txHash: txHash,
      network: quoted.result.network,
      accessToken: accessToken
    });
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
    stageWalletPayment: stageWalletPayment,
    resolvePreferredNetwork: resolvePreferredNetwork,
    describeNetworkAvailability: describeNetworkAvailability
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
