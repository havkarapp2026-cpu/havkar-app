"use strict";

/**
 * Cryptographic checks for official SdI receipt XML.
 * A Signature element alone is not enough.
 * Current official SdI receipt-signing CA material was not published on
 * fatturapa.gov.it documentation pages reviewed on 22/12/2026, so the
 * official trust-anchor list stays empty. Isolated tests may pass a
 * SAMPLE_TEST_ONLY anchor. This module never invents a production CA.
 */

const crypto = require("crypto");
const { SignedXml } = require("xml-crypto");
const { DOMParser } = require("@xmldom/xmldom");
const xpath = require("xpath");

const XMLDSIG_NS = "http://www.w3.org/2000/09/xmldsig#";
const FILTER2 = "http://www.w3.org/2002/06/xmldsig-filter2";
const RSA_SHA256 = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
const EXC_C14N = "http://www.w3.org/2001/10/xml-exc-c14n#";

const OFFICIAL_SDI_RECEIPT_TRUST = Object.freeze({
  verified: false,
  anchors_pem: Object.freeze([]),
  reason: "official_sdi_receipt_signing_ca_not_published_on_fatturapa_docs"
});

class Filter2SubtractSignature {
  process(node) {
    const doc = node && node.nodeType === 9 ? node : node && node.ownerDocument;
    if (!doc) return node;
    const signatures = xpath.select(
      "//*[local-name(.)='Signature' and namespace-uri(.)='" + XMLDSIG_NS + "']",
      doc
    );
    signatures.forEach(function (sig) {
      if (sig.parentNode) sig.parentNode.removeChild(sig);
    });
    return doc;
  }

  getAlgorithmName() {
    return FILTER2;
  }
}

function pemFromCertNode(xml) {
  const m = String(xml || "").match(
    /<(?:[A-Za-z0-9_]+:)?X509Certificate\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_]+:)?X509Certificate>/i
  );
  if (!m) return "";
  const body = m[1].replace(/\s+/g, "");
  if (!body) return "";
  const lines = body.match(/.{1,64}/g) || [];
  return "-----BEGIN CERTIFICATE-----\n" + lines.join("\n") + "\n-----END CERTIFICATE-----\n";
}

function parseCert(pem) {
  try {
    return new crypto.X509Certificate(pem);
  } catch (err) {
    return null;
  }
}

function certCurrentlyValid(cert, now) {
  const t = now instanceof Date ? now.getTime() : Date.now();
  const from = Date.parse(cert.validFrom);
  const to = Date.parse(cert.validTo);
  return Number.isFinite(from) && Number.isFinite(to) && t >= from && t <= to;
}

function issuedBy(child, issuer) {
  if (!child || !issuer) return false;
  if (child.issuer !== issuer.subject) return false;
  try {
    return child.verify(issuer.publicKey) === true;
  } catch (err) {
    return false;
  }
}

function chainToAnchors(leaf, anchors, now) {
  const pool = anchors.slice();
  let current = leaf;
  const seen = new Set();
  for (let depth = 0; depth < 5; depth++) {
    const fp = current.fingerprint256;
    if (seen.has(fp)) return { ok: false, reason: "certificate_chain_loop" };
    seen.add(fp);
    if (!certCurrentlyValid(current, now) && depth > 0) {
      return { ok: false, reason: "issuer_certificate_expired_or_not_yet_valid" };
    }
    for (let i = 0; i < pool.length; i++) {
      const anchor = pool[i];
      if (current.fingerprint256 === anchor.fingerprint256) {
        return { ok: true, anchor_fingerprint256: anchor.fingerprint256 };
      }
      if (issuedBy(current, anchor)) {
        if (!certCurrentlyValid(anchor, now)) {
          return { ok: false, reason: "trust_anchor_expired_or_not_yet_valid" };
        }
        return { ok: true, anchor_fingerprint256: anchor.fingerprint256 };
      }
    }
    const issuer = pool.find(function (candidate) {
      return issuedBy(current, candidate);
    });
    if (!issuer) break;
    current = issuer;
  }
  return { ok: false, reason: "certificate_chain_not_trusted" };
}

function signatureProfileOk(xml) {
  const reasons = [];
  const text = String(xml || "");
  if (!/<(?:[A-Za-z0-9_]+:)?Signature\b[^>]*xmlns(?::[A-Za-z0-9_]+)?="http:\/\/www\.w3\.org\/2000\/09\/xmldsig#"/.test(text) &&
      !text.includes(XMLDSIG_NS)) {
    reasons.push("xmldsig_namespace_missing");
  }
  if (text.indexOf(RSA_SHA256) < 0) reasons.push("signature_method_not_rsa_sha256");
  if (text.indexOf(EXC_C14N) < 0) reasons.push("canonicalization_not_exclusive_c14n");
  if (!/<(?:[A-Za-z0-9_]+:)?SigningTime\b[^>]*>[^<]+<\/(?:[A-Za-z0-9_]+:)?SigningTime>/i.test(text)) {
    reasons.push("xades_signing_time_missing");
  }
  const refs = text.match(/<(?:[A-Za-z0-9_]+:)?Reference\b[^>]*URI="([^"]*)"/gi) || [];
  const uris = [];
  refs.forEach(function (chunk) {
    const m = chunk.match(/URI="([^"]*)"/i);
    if (m) uris.push(m[1]);
  });
  const documentRef = uris.some(function (uri) {
    return uri === "" || /^#[A-Za-z_][\w.-]*$/.test(uri);
  });
  if (!documentRef) reasons.push("document_reference_uri_invalid");
  if (text.indexOf(FILTER2) >= 0) {
    const filterOk =
      /Filter="subtract"/i.test(text) &&
      /\/descendant::(?:[A-Za-z0-9_]+:)?Signature/.test(text);
    if (!filterOk) reasons.push("filter2_transform_not_official_subtract_signature");
  }
  return reasons;
}

function verifyXmlSignature(xml) {
  const doc = new DOMParser().parseFromString(String(xml || ""), "text/xml");
  const signature = xpath.select1(
    "//*[local-name(.)='Signature' and namespace-uri(.)='" + XMLDSIG_NS + "']",
    doc
  );
  if (!signature) {
    return { ok: false, reason: "xml_signature_missing" };
  }
  const verifier = new SignedXml();
  verifier.CanonicalizationAlgorithms[FILTER2] = Filter2SubtractSignature;
  verifier.getCertFromKeyInfo = SignedXml.getCertFromKeyInfo;
  try {
    verifier.loadSignature(signature);
    const ok = verifier.checkSignature(String(xml || "")) === true;
    return ok
      ? { ok: true, reason: null }
      : { ok: false, reason: "xml_signature_invalid" };
  } catch (err) {
    return { ok: false, reason: "xml_signature_invalid" };
  }
}

/**
 * options:
 *   trust_anchors_pem: string[]
 *   isolated_test: boolean — required to use non-official test anchors
 *   now: Date
 */
function verifySdiReceiptCryptography(xml, options) {
  const opts = options || {};
  const now = opts.now instanceof Date ? opts.now : new Date();
  const reasons = [];
  const profileReasons = signatureProfileOk(xml);
  profileReasons.forEach(function (r) {
    reasons.push(r);
  });

  const signaturePresent = /<(?:[A-Za-z0-9_]+:)?Signature\b/i.test(String(xml || ""));
  if (!signaturePresent) reasons.push("xml_signature_missing");

  const signatureCheck = signaturePresent ? verifyXmlSignature(xml) : { ok: false, reason: "xml_signature_missing" };
  if (signaturePresent && !signatureCheck.ok) reasons.push(signatureCheck.reason || "xml_signature_invalid");

  const leafPem = pemFromCertNode(xml);
  const leaf = leafPem ? parseCert(leafPem) : null;
  if (!leaf) reasons.push("signing_certificate_missing_or_unreadable");

  let certificateCurrentlyValid = false;
  if (leaf) {
    certificateCurrentlyValid = certCurrentlyValid(leaf, now);
    if (!certificateCurrentlyValid) reasons.push("signing_certificate_expired_or_not_yet_valid");
  }

  const officialAnchors = OFFICIAL_SDI_RECEIPT_TRUST.anchors_pem.map(parseCert).filter(Boolean);
  const testAnchors = Array.isArray(opts.trust_anchors_pem) ? opts.trust_anchors_pem : [];
  const isolated = opts.isolated_test === true;
  let anchors = officialAnchors;
  let trustSource = "official_sdi";
  if (isolated && testAnchors.length) {
    anchors = testAnchors.map(parseCert).filter(Boolean);
    trustSource = "isolated_test_only";
  } else if (!isolated && testAnchors.length) {
    reasons.push("test_trust_anchors_rejected_outside_isolated_test");
  }

  let trustChainVerified = false;
  let chainReason = null;
  if (!anchors.length) {
    chainReason = OFFICIAL_SDI_RECEIPT_TRUST.reason;
    reasons.push(chainReason);
  } else if (leaf) {
    const chain = chainToAnchors(leaf, anchors, now);
    trustChainVerified = chain.ok === true;
    if (!trustChainVerified) {
      chainReason = chain.reason;
      reasons.push(chain.reason);
    }
  }

  const signatureValueVerified = signatureCheck.ok === true;
  const cryptographicallyVerified =
    signatureValueVerified &&
    certificateCurrentlyValid &&
    trustChainVerified &&
    profileReasons.length === 0;

  return {
    ok: cryptographicallyVerified,
    signature_element_present: signaturePresent,
    signature_value_verified: signatureValueVerified,
    certificate_currently_valid: certificateCurrentlyValid,
    trust_chain_verified: trustChainVerified,
    signature_cryptographically_verified: cryptographicallyVerified,
    official_trust_material_verified: OFFICIAL_SDI_RECEIPT_TRUST.verified,
    trust_source: trustSource,
    signing_certificate_fingerprint256: leaf ? leaf.fingerprint256 : null,
    reasons: reasons,
    error: cryptographicallyVerified ? null : reasons[0] || "signature_not_cryptographically_verified"
  };
}

module.exports = {
  OFFICIAL_SDI_RECEIPT_TRUST,
  verifySdiReceiptCryptography,
  verifyXmlSignature,
  pemFromCertNode
};
