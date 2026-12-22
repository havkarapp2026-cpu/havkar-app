"use strict";

/**
 * Node.js S/MIME verifier for PEC transport messages.
 * Uses pkijs and the Node WebCrypto runtime. Does not spawn the OpenSSL CLI.
 */

function boundaryOf(contentType) {
  const m = String(contentType || "").match(/boundary="?([^";\r\n]+)"?/i);
  return m ? m[1].trim() : "";
}

function headerValue(raw, name) {
  const re = new RegExp("^" + name + ":\\s*([^\\r\\n]*(?:\\r?\\n[ \\t][^\\r\\n]*)*)", "im");
  const m = String(raw || "").match(re);
  return m ? m[1].replace(/\r?\n[ \t]/g, " ").trim() : "";
}

function derToPem(der) {
  const b64 = Buffer.from(der).toString("base64");
  const lines = b64.match(/.{1,64}/g) || [];
  return "-----BEGIN CERTIFICATE-----\n" + lines.join("\n") + "\n-----END CERTIFICATE-----\n";
}

/**
 * Extract the exact signed MIME entity and detached PKCS#7 signature.
 * The CRLF that introduces the closing boundary is not part of the signed content.
 */
function asBuffer(rawMime) {
  if (Buffer.isBuffer(rawMime)) return rawMime;
  return Buffer.from(String(rawMime || ""), "utf8");
}

function indexOfBytes(buf, needle, from) {
  return buf.indexOf(needle, from || 0);
}

function extractDetachedSmimeParts(rawMime) {
  const rawBuf = asBuffer(rawMime);
  const raw = rawBuf.toString("utf8");
  const contentType = headerValue(raw, "Content-Type");
  if (!/multipart\/signed/i.test(contentType)) {
    return { ok: false, error: "pec_transport_not_multipart_signed" };
  }
  const boundary = boundaryOf(contentType);
  if (!boundary) return { ok: false, error: "smime_boundary_missing" };

  const marker = Buffer.from("--" + boundary, "utf8");
  const first = indexOfBytes(rawBuf, marker, 0);
  if (first < 0) return { ok: false, error: "smime_boundary_missing" };
  let cursor = first + marker.length;
  if (rawBuf[cursor] === 0x0d && rawBuf[cursor + 1] === 0x0a) cursor += 2;
  else if (rawBuf[cursor] === 0x0a) cursor += 1;
  else return { ok: false, error: "smime_signed_part_missing" };

  const crMarker = Buffer.concat([Buffer.from("\r\n"), marker]);
  const lfMarker = Buffer.concat([Buffer.from("\n"), marker]);
  let signedEnd = indexOfBytes(rawBuf, crMarker, cursor);
  if (signedEnd < 0) signedEnd = indexOfBytes(rawBuf, lfMarker, cursor);
  if (signedEnd < 0) return { ok: false, error: "smime_signed_part_missing" };
  const signedContent = rawBuf.subarray(cursor, signedEnd);

  const sigStart = indexOfBytes(rawBuf, marker, signedEnd + 1);
  if (sigStart < 0) return { ok: false, error: "smime_signature_part_missing" };
  let sigCursor = sigStart + marker.length;
  if (rawBuf[sigCursor] === 0x0d && rawBuf[sigCursor + 1] === 0x0a) sigCursor += 2;
  else if (rawBuf[sigCursor] === 0x0a) sigCursor += 1;
  let sigEnd = indexOfBytes(rawBuf, crMarker, sigCursor);
  if (sigEnd < 0) sigEnd = indexOfBytes(rawBuf, lfMarker, sigCursor);
  if (sigEnd < 0) return { ok: false, error: "smime_signature_part_missing" };
  const sigPart = rawBuf.subarray(sigCursor, sigEnd).toString("utf8");
  if (!/application\/(?:pkcs7|x-pkcs7)-signature/i.test(sigPart)) {
    return { ok: false, error: "smime_signature_part_missing" };
  }
  const sep = sigPart.search(/\r?\n\r?\n/);
  if (sep < 0) return { ok: false, error: "smime_signature_part_missing" };
  const sigBody = sigPart.slice(sep).replace(/^\r?\n\r?\n/, "").replace(/\s+/g, "");
  if (!sigBody) return { ok: false, error: "smime_signature_part_missing" };
  const signatureDer = Buffer.from(sigBody, "base64");
  if (!signatureDer.length) return { ok: false, error: "smime_signature_undecodable" };

  return {
    ok: true,
    signed_content: signedContent,
    signature_der: signatureDer
  };
}

async function loadPkijs() {
  const pkijs = await import("pkijs");
  const asn1js = await import("asn1js");
  return { pkijs: pkijs, asn1js: asn1js };
}

function certificateDer(cert) {
  const ber = cert.toSchema().toBER(false);
  return Buffer.from(ber);
}

/**
 * Verify a detached S/MIME signature and return the signer certificate PEM.
 * Chain trust is checked by the caller against official or isolated anchors.
 */
async function verifyDetachedSmime(rawMime) {
  const parts = extractDetachedSmimeParts(rawMime);
  if (!parts.ok) {
    return {
      ok: false,
      signature_verified: false,
      signer_pem: null,
      error: parts.error
    };
  }

  try {
    const loaded = await loadPkijs();
    const der = parts.signature_der;
    const asn1 = loaded.asn1js.fromBER(
      der.buffer.slice(der.byteOffset, der.byteOffset + der.byteLength)
    );
    if (asn1.offset === -1) {
      return {
        ok: false,
        signature_verified: false,
        signer_pem: null,
        error: "smime_signature_undecodable"
      };
    }
    const contentInfo = new loaded.pkijs.ContentInfo({ schema: asn1.result });
    const signed = new loaded.pkijs.SignedData({ schema: contentInfo.content });
    const verified = await signed.verify({
      signer: 0,
      data: parts.signed_content,
      checkChain: false
    });
    if (verified !== true) {
      return {
        ok: false,
        signature_verified: false,
        signer_pem: null,
        error: "pec_smime_signature_invalid"
      };
    }
    const certs = signed.certificates || [];
    if (!certs.length) {
      return {
        ok: false,
        signature_verified: true,
        signer_pem: null,
        error: "pec_signer_certificate_missing"
      };
    }
    return {
      ok: true,
      signature_verified: true,
      signer_pem: derToPem(certificateDer(certs[0])),
      signed_content: parts.signed_content,
      error: null
    };
  } catch (err) {
    return {
      ok: false,
      signature_verified: false,
      signer_pem: null,
      error: "pec_smime_signature_invalid"
    };
  }
}

module.exports = {
  extractDetachedSmimeParts,
  verifyDetachedSmime
};
