"use strict";

/**
 * PEC transport authenticity, isolated.
 * Official AgID rules: the transport envelope is S/MIME multipart/signed
 * and signed by the PEC gestore. Live mailbox FETCH is not performed here.
 */

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const TRUST_DIR = path.join(__dirname, "..", "trust", "pec");
const OFFICIAL_PEC_TRUST_FILES = Object.freeze([
  "agid-ca1.pem",
  "actalis-authentication-root.pem",
  "agid-ca-smime-rsa-2026.pem",
  "actalis-smime-rsa-root-ca-2025.pem"
]);

function readPem(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function officialPecTrustAnchors() {
  return OFFICIAL_PEC_TRUST_FILES.map(function (name) {
    return readPem(path.join(TRUST_DIR, name));
  });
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
  return t >= Date.parse(cert.validFrom) && t <= Date.parse(cert.validTo);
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
  for (let i = 0; i < anchors.length; i++) {
    const anchor = anchors[i];
    if (!certCurrentlyValid(anchor, now)) continue;
    if (leaf.fingerprint256 === anchor.fingerprint256) return true;
    if (issuedBy(leaf, anchor)) return true;
    for (let j = 0; j < anchors.length; j++) {
      const mid = anchors[j];
      if (issuedBy(leaf, mid) && (mid.fingerprint256 === anchor.fingerprint256 || issuedBy(mid, anchor))) {
        return certCurrentlyValid(mid, now);
      }
    }
  }
  return false;
}

function headerValue(raw, name) {
  const re = new RegExp("^" + name + ":\\s*([^\\r\\n]*(?:\\r?\\n[ \\t][^\\r\\n]*)*)", "im");
  const m = String(raw || "").match(re);
  return m ? m[1].replace(/\r?\n[ \t]/g, " ").trim() : "";
}

function certEmails(cert) {
  const emails = [];
  const subject = String(cert.subject || "");
  const emailMatch = subject.match(/emailAddress=([^,\n]+)/i);
  if (emailMatch) emails.push(emailMatch[1].trim().toLowerCase());
  const alt = String(cert.subjectAltName || "");
  alt.split(",").forEach(function (part) {
    const m = part.trim().match(/^email:(.+)$/i);
    if (m) emails.push(m[1].trim().toLowerCase());
  });
  return emails;
}

function fromAddress(fromHeader) {
  const m = String(fromHeader || "").match(/<([^>]+)>/);
  return (m ? m[1] : fromHeader).trim().toLowerCase();
}

function opensslEnvWithoutLibraryPath() {
  const env = Object.assign({}, process.env);
  delete env.LD_LIBRARY_PATH;
  return env;
}

function runOpenssl(args) {
  const attempts = [
    { encoding: "utf8" },
    { encoding: "utf8", env: opensslEnvWithoutLibraryPath() }
  ];
  let last = { status: 1, error: null, stdout: "", stderr: "" };
  for (let i = 0; i < attempts.length; i++) {
    try {
      last = spawnSync("openssl", args, attempts[i]);
    } catch (err) {
      last = {
        status: 1,
        error: err,
        stdout: "",
        stderr: String((err && err.message) || err)
      };
    }
    if (last && last.status === 0) return last;
  }
  return last;
}

function opensslAvailable() {
  const probe = runOpenssl(["version"]);
  return Boolean(probe && probe.status === 0);
}

/**
 * Non-secret runtime probe. Reports only whether the openssl CLI can run.
 * Does not read a mailbox and does not return environment values.
 */
function probeOpensslRuntime() {
  const probe = runOpenssl(["version"]);
  const ok = Boolean(probe && probe.status === 0);
  return {
    ok: ok,
    openssl_cli: ok,
    node: process.version,
    spawn_error: probe && probe.error ? String(probe.error.code || "spawn_failed") : null,
    status: probe && typeof probe.status === "number" ? probe.status : null
  };
}

/**
 * Verify an isolated S/MIME PEC transport message.
 * options.isolated_test + options.trust_anchors_pem for SAMPLE_TEST_ONLY CA.
 * Production/default uses official AgID CA1 and Actalis root.
 */
function verifyPecMessageAuthenticity(rawMime, options) {
  const opts = options || {};
  const now = opts.now instanceof Date ? opts.now : new Date();
  const raw = String(rawMime || "");
  const reasons = [];

  if (!/multipart\/signed/i.test(raw) || !/application\/(?:pkcs7|x-pkcs7)-signature/i.test(raw)) {
    reasons.push("pec_transport_not_multipart_signed");
  }
  if (!opensslAvailable()) reasons.push("openssl_unavailable_for_smime_verify");

  const isolated = opts.isolated_test === true;
  let anchorsPem = [];
  try {
    anchorsPem = officialPecTrustAnchors();
  } catch (err) {
    reasons.push("official_pec_trust_anchors_unreadable");
  }
  let trustSource = "official_agid_pec_cas";
  if (isolated && Array.isArray(opts.trust_anchors_pem) && opts.trust_anchors_pem.length) {
    anchorsPem = opts.trust_anchors_pem;
    trustSource = "isolated_test_only";
  } else if (!isolated && Array.isArray(opts.trust_anchors_pem) && opts.trust_anchors_pem.length) {
    reasons.push("test_trust_anchors_rejected_outside_isolated_test");
  }

  let signatureVerified = false;
  let signer = null;
  if (reasons.indexOf("pec_transport_not_multipart_signed") < 0 && opensslAvailable()) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "havkar-pec-smime-"));
    const msgPath = path.join(dir, "message.eml");
    const caPath = path.join(dir, "anchors.pem");
    const signerPath = path.join(dir, "signer.pem");
    try {
      fs.writeFileSync(msgPath, raw);
      fs.writeFileSync(caPath, anchorsPem.join("\n"));
      const verified = runOpenssl([
        "cms",
        "-verify",
        "-in",
        msgPath,
        "-inform",
        "SMIME",
        "-CAfile",
        caPath,
        "-signer",
        signerPath,
        "-out",
        path.join(dir, "payload.txt")
      ]);
      signatureVerified = verified.status === 0;
      if (!signatureVerified) reasons.push("pec_smime_signature_invalid");
      if (signatureVerified && fs.existsSync(signerPath)) {
        signer = parseCert(fs.readFileSync(signerPath, "utf8"));
      }
    } finally {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch (err) {
        // Temp cleanup failure does not change the verification result.
      }
    }
  }

  let certificateCurrentlyValid = false;
  let trustChainVerified = false;
  if (!signer) {
    if (signatureVerified) reasons.push("pec_signer_certificate_missing");
  } else {
    certificateCurrentlyValid = certCurrentlyValid(signer, now);
    if (!certificateCurrentlyValid) reasons.push("pec_signer_certificate_expired_or_not_yet_valid");
    const anchors = anchorsPem.map(parseCert).filter(Boolean);
    trustChainVerified = chainToAnchors(signer, anchors, now);
    if (!trustChainVerified) reasons.push("pec_signer_certificate_chain_not_trusted");
    const from = fromAddress(headerValue(raw, "From"));
    const emails = certEmails(signer);
    if (from && emails.length && emails.indexOf(from) < 0) {
      reasons.push("pec_from_does_not_match_signer_certificate");
    }
  }

  const ok =
    reasons.length === 0 &&
    signatureVerified &&
    certificateCurrentlyValid &&
    trustChainVerified;

  return {
    ok: ok,
    pec_message_authentic: ok,
    signature_verified: signatureVerified,
    certificate_currently_valid: certificateCurrentlyValid,
    trust_chain_verified: trustChainVerified,
    trust_source: trustSource,
    signer_fingerprint256: signer ? signer.fingerprint256 : null,
    reasons: reasons,
    error: ok ? null : reasons[0] || "pec_message_not_authentic"
  };
}

module.exports = {
  officialPecTrustAnchors,
  probeOpensslRuntime,
  verifyPecMessageAuthenticity
};
