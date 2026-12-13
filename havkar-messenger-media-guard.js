/**
 * HAVKAR Messenger — chat media validation + signed-URL policy (Round 3 item 5).
 * Pure helpers; no secrets. Bucket remains private; short TTL + refresh-on-open.
 */
(function (global) {
  "use strict";

  var BUILD = "hm-media-guard-20261213r3";
  /** Align client + server soft limit (bytes). Bucket file_size_limit must match. */
  var MAX_BYTES = 8 * 1024 * 1024;
  /** Short signed URL lifetime — refresh on open so members keep access. */
  var SIGNED_TTL_SEC = 60 * 60; // 1 hour
  var BUCKET = "marketplace-media";

  var ALLOWED_MIME = {
    image: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    video: ["video/mp4", "video/webm"],
    audio: [
      "audio/webm",
      "audio/mpeg",
      "audio/mp4",
      "audio/ogg",
      "audio/wav",
      "audio/x-wav",
      "audio/wave",
      "audio/aac"
    ],
    file: ["application/pdf", "text/plain"]
  };

  function u8(buf, i) {
    return buf && buf.length > i ? buf[i] : -1;
  }

  /** Sniff a few magic bytes — rejects empty/spoofed Content-Type alone. */
  function sniffKind(bytes) {
    if (!bytes || bytes.length < 4) return null;
    if (u8(bytes, 0) === 0xff && u8(bytes, 1) === 0xd8 && u8(bytes, 2) === 0xff) {
      return { kind: "image", mime: "image/jpeg" };
    }
    if (
      u8(bytes, 0) === 0x89 &&
      u8(bytes, 1) === 0x50 &&
      u8(bytes, 2) === 0x4e &&
      u8(bytes, 3) === 0x47
    ) {
      return { kind: "image", mime: "image/png" };
    }
    if (
      u8(bytes, 0) === 0x47 &&
      u8(bytes, 1) === 0x49 &&
      u8(bytes, 2) === 0x46 &&
      u8(bytes, 3) === 0x38
    ) {
      return { kind: "image", mime: "image/gif" };
    }
    if (
      bytes.length >= 12 &&
      u8(bytes, 0) === 0x52 &&
      u8(bytes, 1) === 0x49 &&
      u8(bytes, 2) === 0x46 &&
      u8(bytes, 3) === 0x46 &&
      u8(bytes, 8) === 0x57 &&
      u8(bytes, 9) === 0x45 &&
      u8(bytes, 10) === 0x42 &&
      u8(bytes, 11) === 0x50
    ) {
      return { kind: "image", mime: "image/webp" };
    }
    if (
      u8(bytes, 0) === 0x25 &&
      u8(bytes, 1) === 0x50 &&
      u8(bytes, 2) === 0x44 &&
      u8(bytes, 3) === 0x46
    ) {
      return { kind: "file", mime: "application/pdf" };
    }
    if (
      u8(bytes, 0) === 0x1a &&
      u8(bytes, 1) === 0x45 &&
      u8(bytes, 2) === 0xdf &&
      u8(bytes, 3) === 0xa3
    ) {
      return { kind: "video", mime: "video/webm" }; // also audio/webm container
    }
    // ISO BMFF (mp4/m4a): ....ftyp
    if (
      bytes.length >= 8 &&
      u8(bytes, 4) === 0x66 &&
      u8(bytes, 5) === 0x74 &&
      u8(bytes, 6) === 0x79 &&
      u8(bytes, 7) === 0x70
    ) {
      return { kind: "video", mime: "video/mp4" };
    }
    return null;
  }

  function validateMeta(file, kindHint) {
    if (!file) return { ok: false, error: "no_file" };
    if (file.size > MAX_BYTES) return { ok: false, error: "file_too_large" };
    var rawType = String(file.type || "").toLowerCase().trim();
    if (rawType === "image/svg+xml" || /\.svg(?:$|\?)/i.test(String(file.name || ""))) {
      return { ok: false, error: "svg_not_allowed" };
    }
    var kind =
      kindHint ||
      (rawType.indexOf("image/") === 0
        ? "image"
        : rawType.indexOf("video/") === 0
          ? "video"
          : rawType.indexOf("audio/") === 0
            ? "audio"
            : "file");
    var allowed = ALLOWED_MIME[kind] || ALLOWED_MIME.file;
    if (rawType && allowed.indexOf(rawType) === -1) {
      var name = String(file.name || "").toLowerCase();
      var byExt =
        kind === "file" && (/\.pdf$/i.test(name) || /\.txt$/i.test(name));
      if (!byExt) return { ok: false, error: "mime_not_allowed", mime: rawType, kind: kind };
    }
    if (!rawType && kind === "file") {
      var n = String(file.name || "").toLowerCase();
      if (!/\.pdf$/i.test(n) && !/\.txt$/i.test(n)) {
        return { ok: false, error: "mime_not_allowed", mime: "", kind: kind };
      }
    }
    return { ok: true, kind: kind };
  }

  /**
   * Async content check: meta + magic bytes (text/plain exempt).
   * @param {Blob|File} file
   * @param {string=} kindHint
   */
  async function validateFileContent(file, kindHint) {
    var meta = validateMeta(file, kindHint);
    if (!meta.ok) return meta;
    if (meta.kind === "file" && /text\/plain/i.test(String(file.type || ""))) {
      return meta;
    }
    if (meta.kind === "file" && /\.txt$/i.test(String(file.name || ""))) {
      return meta;
    }
    var slice = file.slice(0, 16);
    var buf = new Uint8Array(await slice.arrayBuffer());
    var sniffed = sniffKind(buf);
    if (!sniffed) {
      // audio/mpeg often lacks stable leading magic in short slice — allow listed audio MIME.
      if (meta.kind === "audio" && ALLOWED_MIME.audio.indexOf(String(file.type || "").toLowerCase()) >= 0) {
        return meta;
      }
      return { ok: false, error: "content_mismatch" };
    }
    if (meta.kind === "audio" && sniffed.kind === "video" && sniffed.mime === "video/webm") {
      // WebM container used for voice notes.
      return { ok: true, kind: "audio", sniffed_mime: "audio/webm" };
    }
    if (meta.kind === "image" && sniffed.kind !== "image") {
      return { ok: false, error: "content_mismatch" };
    }
    if (meta.kind === "video" && sniffed.kind !== "video") {
      return { ok: false, error: "content_mismatch" };
    }
    if (meta.kind === "file" && sniffed.mime !== "application/pdf") {
      return { ok: false, error: "content_mismatch" };
    }
    return { ok: true, kind: meta.kind, sniffed_mime: sniffed.mime };
  }

  function extractStoragePathFromSignedUrl(url) {
    var s = String(url || "");
    var m = s.match(
      /\/storage\/v1\/object\/sign\/([^/]+)\/([^?]+)/i
    );
    if (!m) return null;
    try {
      return decodeURIComponent(m[2]);
    } catch (_e) {
      return m[2];
    }
  }

  function extractBucketFromSignedUrl(url) {
    var s = String(url || "");
    var m = s.match(/\/storage\/v1\/object\/sign\/([^/]+)\//i);
    return m ? m[1] : BUCKET;
  }

  var api = {
    BUILD: BUILD,
    MAX_BYTES: MAX_BYTES,
    SIGNED_TTL_SEC: SIGNED_TTL_SEC,
    BUCKET: BUCKET,
    ALLOWED_MIME: ALLOWED_MIME,
    sniffKind: sniffKind,
    validateMeta: validateMeta,
    validateFileContent: validateFileContent,
    extractStoragePathFromSignedUrl: extractStoragePathFromSignedUrl,
    extractBucketFromSignedUrl: extractBucketFromSignedUrl
  };

  global.HavkarMessengerMediaGuard = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? window
      : typeof global !== "undefined"
        ? global
        : this
);
