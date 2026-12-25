/*
 * Native PDF writer for HAVKAR payment receipts and the Italian accountant report.
 * Embeds the official HAVKAR mark and subset fonts. No external PDF dependency.
 */

const assets = require("./havkar-finance-pdf-assets.cjs");
const {
  normalizeLang,
  isRtl,
  receiptStrings,
  translatePaymentDescription
} = require("./havkar-finance-pdf-i18n.cjs");

function pdfEscape(text) {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function euros(cents) {
  return (Math.round(Number(cents) || 0) / 100).toFixed(2);
}

function pickCents(summary, keys) {
  const s = summary || {};
  for (let i = 0; i < keys.length; i += 1) {
    if (s[keys[i]] != null && s[keys[i]] !== "") {
      return Number(s[keys[i]]) || 0;
    }
  }
  return 0;
}

function pickCount(summary, keys) {
  const s = summary || {};
  for (let i = 0; i < keys.length; i += 1) {
    if (s[keys[i]] != null && s[keys[i]] !== "") {
      return Number(s[keys[i]]) || 0;
    }
  }
  return 0;
}

function readU16(buf, off) {
  return buf.readUInt16BE(off);
}
function readI16(buf, off) {
  return buf.readInt16BE(off);
}
function readU32(buf, off) {
  return buf.readUInt32BE(off);
}

function parseTtf(buf) {
  const numTables = readU16(buf, 4);
  const tables = {};
  for (let i = 0; i < numTables; i += 1) {
    const off = 12 + i * 16;
    const tag = buf.toString("ascii", off, off + 4);
    tables[tag] = { offset: readU32(buf, off + 8), length: readU32(buf, off + 12) };
  }
  const head = tables.head.offset;
  const unitsPerEm = readU16(buf, head + 18);
  const hhea = tables.hhea.offset;
  const ascent = readI16(buf, hhea + 4);
  const descent = readI16(buf, hhea + 6);
  const numHMetrics = readU16(buf, hhea + 34);
  const maxp = tables.maxp.offset;
  const numGlyphs = readU16(buf, maxp + 4);
  const hmtx = tables.hmtx.offset;
  const advances = new Array(numGlyphs);
  let lastAdvance = 0;
  for (let g = 0; g < numGlyphs; g += 1) {
    if (g < numHMetrics) {
      lastAdvance = readU16(buf, hmtx + g * 4);
    }
    advances[g] = lastAdvance;
  }
  const cmapOff = tables.cmap.offset;
  const cmapNum = readU16(buf, cmapOff + 2);
  let cmap = null;
  for (let i = 0; i < cmapNum; i += 1) {
    const rec = cmapOff + 4 + i * 8;
    const platform = readU16(buf, rec);
    const encoding = readU16(buf, rec + 2);
    const subOff = cmapOff + readU32(buf, rec + 4);
    const format = readU16(buf, subOff);
    if (
      (platform === 3 && (encoding === 1 || encoding === 10)) ||
      (platform === 0 && (encoding === 3 || encoding === 4 || format === 12))
    ) {
      cmap = { format: format, offset: subOff };
      if (format === 12 || (platform === 3 && encoding === 10)) break;
    }
  }
  if (!cmap) {
    throw new Error("pdf_font_cmap_missing");
  }
  const map = new Map();
  if (cmap.format === 4) {
    const segCount = readU16(buf, cmap.offset + 6) / 2;
    const endOff = cmap.offset + 14;
    const startOff = endOff + 2 + segCount * 2;
    const deltaOff = startOff + segCount * 2;
    const rangeOff = deltaOff + segCount * 2;
    for (let s = 0; s < segCount; s += 1) {
      const end = readU16(buf, endOff + s * 2);
      const start = readU16(buf, startOff + s * 2);
      const delta = readI16(buf, deltaOff + s * 2);
      const range = readU16(buf, rangeOff + s * 2);
      for (let c = start; c <= end; c += 1) {
        let gid = 0;
        if (range === 0) {
          gid = (c + delta) & 0xffff;
        } else {
          const glyphOff = rangeOff + s * 2 + range + (c - start) * 2;
          gid = readU16(buf, glyphOff);
          if (gid) gid = (gid + delta) & 0xffff;
        }
        if (gid) map.set(c, gid);
      }
    }
  } else if (cmap.format === 12) {
    const nGroups = readU32(buf, cmap.offset + 12);
    for (let g = 0; g < nGroups; g += 1) {
      const off = cmap.offset + 16 + g * 12;
      const start = readU32(buf, off);
      const end = readU32(buf, off + 4);
      const startGid = readU32(buf, off + 8);
      for (let c = start; c <= end; c += 1) {
        map.set(c, startGid + (c - start));
      }
    }
  } else {
    throw new Error("pdf_font_cmap_unsupported");
  }
  return {
    buf: buf,
    unitsPerEm: unitsPerEm,
    ascent: ascent,
    descent: descent,
    advances: advances,
    cmap: map,
    numGlyphs: numGlyphs
  };
}

const FONTS = {
  latin: parseTtf(assets.latinFont),
  arabic: parseTtf(assets.arabicFont),
  deva: parseTtf(assets.devaFont),
  cjk: parseTtf(assets.cjkFont)
};

function jpegSize(buf) {
  let i = 2;
  while (i < buf.length - 8) {
    if (buf[i] !== 0xff) break;
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return { width: 180, height: 180 };
}

const LOGO = assets.logoJpeg;
const LOGO_SIZE = jpegSize(LOGO);

const ARABIC_FORMS = {
  0x0621: [0xfe80],
  0x0622: [0xfe81, 0xfe82],
  0x0623: [0xfe83, 0xfe84],
  0x0624: [0xfe85, 0xfe86],
  0x0625: [0xfe87, 0xfe88],
  0x0626: [0xfe89, 0xfe8a, 0xfe8b, 0xfe8c],
  0x0627: [0xfe8d, 0xfe8e],
  0x0628: [0xfe8f, 0xfe90, 0xfe91, 0xfe92],
  0x0629: [0xfe93, 0xfe94],
  0x062a: [0xfe95, 0xfe96, 0xfe97, 0xfe98],
  0x062b: [0xfe99, 0xfe9a, 0xfe9b, 0xfe9c],
  0x062c: [0xfe9d, 0xfe9e, 0xfe9f, 0xfea0],
  0x062d: [0xfea1, 0xfea2, 0xfea3, 0xfea4],
  0x062e: [0xfea5, 0xfea6, 0xfea7, 0xfea8],
  0x062f: [0xfea9, 0xfeaa],
  0x0630: [0xfeab, 0xfeac],
  0x0631: [0xfead, 0xfeae],
  0x0632: [0xfeaf, 0xfeb0],
  0x0633: [0xfeb1, 0xfeb2, 0xfeb3, 0xfeb4],
  0x0634: [0xfeb5, 0xfeb6, 0xfeb7, 0xfeb8],
  0x0635: [0xfeb9, 0xfeba, 0xfebb, 0xfebc],
  0x0636: [0xfebd, 0xfebe, 0xfebf, 0xfec0],
  0x0637: [0xfec1, 0xfec2, 0xfec3, 0xfec4],
  0x0638: [0xfec5, 0xfec6, 0xfec7, 0xfec8],
  0x0639: [0xfec9, 0xfeca, 0xfecb, 0xfecc],
  0x063a: [0xfecd, 0xfece, 0xfecf, 0xfed0],
  0x0641: [0xfed1, 0xfed2, 0xfed3, 0xfed4],
  0x0642: [0xfed5, 0xfed6, 0xfed7, 0xfed8],
  0x0643: [0xfed9, 0xfeda, 0xfedb, 0xfedc],
  0x0644: [0xfedd, 0xfede, 0xfedf, 0xfee0],
  0x0645: [0xfee1, 0xfee2, 0xfee3, 0xfee4],
  0x0646: [0xfee5, 0xfee6, 0xfee7, 0xfee8],
  0x0647: [0xfee9, 0xfeea, 0xfeeb, 0xfeec],
  0x0648: [0xfeed, 0xfeee],
  0x0649: [0xfeef, 0xfef0],
  0x064a: [0xfef1, 0xfef2, 0xfef3, 0xfef4],
  0x067e: [0xfb56, 0xfb57, 0xfb58, 0xfb59],
  0x0686: [0xfb7a, 0xfb7b, 0xfb7c, 0xfb7d],
  0x0698: [0xfb8a, 0xfb8b],
  0x06a9: [0xfb8e, 0xfb8f, 0xfb90, 0xfb91],
  0x06af: [0xfb92, 0xfb93, 0xfb94, 0xfb95],
  0x06cc: [0xfbfc, 0xfbfd, 0xfbfe, 0xfbff]
};

function isArabicChar(cp) {
  return (
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff)
  );
}

function arabicJoinsLeft(cp) {
  const forms = ARABIC_FORMS[cp];
  return Boolean(forms && forms.length === 4);
}

function reshapeArabic(text) {
  const chars = Array.from(String(text || ""));
  const out = [];
  for (let i = 0; i < chars.length; i += 1) {
    const cp = chars[i].codePointAt(0);
    const forms = ARABIC_FORMS[cp];
    if (!forms) {
      out.push(chars[i]);
      continue;
    }
    const prev = i > 0 ? chars[i - 1].codePointAt(0) : 0;
    const next = i < chars.length - 1 ? chars[i + 1].codePointAt(0) : 0;
    const joinPrev = arabicJoinsLeft(prev);
    const joinNext = Boolean(ARABIC_FORMS[next]);
    let form = 0;
    if (forms.length === 2) {
      form = joinPrev ? 1 : 0;
    } else if (forms.length === 4) {
      if (joinPrev && joinNext) form = 3;
      else if (joinPrev) form = 1;
      else if (joinNext) form = 2;
    }
    out.push(String.fromCodePoint(forms[form] || cp));
  }
  return out.join("");
}

function fontKeyForChar(ch) {
  const cp = ch.codePointAt(0);
  if (isArabicChar(cp)) return "arabic";
  if (cp >= 0x0900 && cp <= 0x097f) return "deva";
  if (
    (cp >= 0x2e80 && cp <= 0x9fff) ||
    (cp >= 0xac00 && cp <= 0xd7af) ||
    (cp >= 0x3040 && cp <= 0x30ff) ||
    (cp >= 0xff00 && cp <= 0xffef)
  ) {
    return "cjk";
  }
  if (cp <= 0x024f || cp === 0x20ac) return "latin";
  if (FONTS.latin.cmap.has(cp)) return "latin";
  if (FONTS.cjk.cmap.has(cp)) return "cjk";
  if (FONTS.arabic.cmap.has(cp)) return "arabic";
  if (FONTS.deva.cmap.has(cp)) return "deva";
  return "latin";
}

function glyphId(font, cp) {
  if (font.cmap.has(cp)) return font.cmap.get(cp);
  if (font.cmap.has(0x3f)) return font.cmap.get(0x3f);
  return 0;
}

function measure(text, size) {
  let width = 0;
  Array.from(String(text || "")).forEach(function (ch) {
    const font = FONTS[fontKeyForChar(ch)];
    const gid = glyphId(font, ch.codePointAt(0));
    width += ((font.advances[gid] || 0) * size) / font.unitsPerEm;
  });
  return width;
}

function wrapText(text, size, maxWidth) {
  const raw = String(text || "");
  if (!raw) return [""];
  const words = raw.split(/(\s+)/);
  const lines = [];
  let current = "";
  function pushBroken(token) {
    let chunk = "";
    Array.from(token).forEach(function (ch) {
      const nextChunk = chunk + ch;
      if (chunk && measure(nextChunk, size) > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = nextChunk;
      }
    });
    return chunk;
  }
  words.forEach(function (word) {
    if (word.trim() && measure(word, size) > maxWidth) {
      if (current.trim()) lines.push(current.trim());
      current = pushBroken(word);
      return;
    }
    const next = current + word;
    if (current && measure(next, size) > maxWidth) {
      lines.push(current.trim());
      current = word.trim() ? word : "";
    } else {
      current = next;
    }
  });
  if (current.trim()) lines.push(current.trim());
  return lines.length ? lines : [""];
}

function encodeRun(font, text) {
  const hex = [];
  Array.from(text).forEach(function (ch) {
    const gid = glyphId(font, ch.codePointAt(0));
    hex.push(gid.toString(16).padStart(4, "0"));
  });
  return hex.join("");
}

function drawText(ops, text, x, y, size, rtl) {
  const prepared = reshapeArabic(String(text || ""));
  const chars = Array.from(prepared);
  if (!chars.length) return;
  const runs = [];
  chars.forEach(function (ch) {
    const key = fontKeyForChar(ch);
    if (!runs.length || runs[runs.length - 1].key !== key) {
      runs.push({ key: key, text: ch });
    } else {
      runs[runs.length - 1].text += ch;
    }
  });
  let cursor = x;
  const ordered = rtl ? runs.slice().reverse() : runs;
  if (rtl) {
    const total = measure(prepared, size);
    cursor = x - total;
  }
  ordered.forEach(function (run) {
    const visual = rtl && run.key === "arabic" ? Array.from(run.text).reverse().join("") : run.text;
    const fontName = { latin: "F1", arabic: "F2", deva: "F3", cjk: "F4" }[run.key];
    ops.push("BT");
    ops.push("/" + fontName + " " + size + " Tf");
    ops.push("1 0 0 1 " + cursor.toFixed(2) + " " + y.toFixed(2) + " Tm");
    ops.push("<" + encodeRun(FONTS[run.key], visual) + "> Tj");
    ops.push("ET");
    cursor += measure(run.text, size);
  });
}

function collectUsedGlyphs(texts) {
  const used = { latin: new Set([0]), arabic: new Set([0]), deva: new Set([0]), cjk: new Set([0]) };
  texts.forEach(function (text) {
    Array.from(reshapeArabic(String(text || ""))).forEach(function (ch) {
      const key = fontKeyForChar(ch);
      used[key].add(glyphId(FONTS[key], ch.codePointAt(0)));
    });
  });
  return used;
}

function toUnicodeCmap(font, gids) {
  const pairs = [];
  gids.forEach(function (gid) {
    let found = null;
    font.cmap.forEach(function (mapped, cp) {
      if (mapped === gid && found == null) found = cp;
    });
    if (found != null) pairs.push({ gid: gid, cp: found });
  });
  const lines = [
    "/CIDInit /ProcSet findresource begin",
    "12 dict begin",
    "begincmap",
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
    "/CMapName /Adobe-Identity-UCS def",
    "/CMapType 2 def",
    "1 begincodespacerange",
    "<0000> <FFFF>",
    "endcodespacerange",
    pairs.length + " beginbfchar"
  ];
  pairs.forEach(function (pair) {
    const uni =
      pair.cp <= 0xffff
        ? pair.cp.toString(16).padStart(4, "0")
        : "";
    if (uni) {
      lines.push(
        "<" + pair.gid.toString(16).padStart(4, "0") + "> <" + uni + ">"
      );
    }
  });
  lines.push("endbfchar", "endcmap", "CMapName currentdict /CMap defineresource pop", "end", "end");
  return lines.join("\n");
}

function widthsArray(font, gids) {
  const parts = [];
  Array.from(gids)
    .sort(function (a, b) { return a - b; })
    .forEach(function (gid) {
      const w = Math.round(((font.advances[gid] || 0) * 1000) / font.unitsPerEm);
      parts.push(gid + " [" + w + "]");
    });
  return parts.join(" ");
}

function buildPdf(contentStream, usedGlyphs, extraContentStreams) {
  const streams = [String(contentStream || "")].concat(
    Array.isArray(extraContentStreams)
      ? extraContentStreams.map(function (stream) {
          return String(stream || "");
        })
      : []
  );
  const objects = [];
  function add(obj) {
    objects.push(obj);
    return objects.length;
  }
  const catalogId = add("");
  const pagesId = add("");
  const pageIds = [];
  const contentIds = [];
  streams.forEach(function () {
    pageIds.push(add(""));
    contentIds.push(add(""));
  });
  const imageId = add("");
  const fontIds = {};
  ["latin", "arabic", "deva", "cjk"].forEach(function (key) {
    fontIds[key] = {
      type0: add(""),
      cid: add(""),
      desc: add(""),
      file: add(""),
      uni: add("")
    };
  });

  objects[catalogId - 1] =
    catalogId + " 0 obj<< /Type /Catalog /Pages " + pagesId + " 0 R >>endobj\n";
  objects[pagesId - 1] =
    pagesId +
    " 0 obj<< /Type /Pages /Kids [" +
    pageIds
      .map(function (id) {
        return id + " 0 R";
      })
      .join(" ") +
    "] /Count " +
    streams.length +
    " >>endobj\n";
  const pageResources =
    " /Resources<< /Font<< /F1 " +
    fontIds.latin.type0 +
    " 0 R /F2 " +
    fontIds.arabic.type0 +
    " 0 R /F3 " +
    fontIds.deva.type0 +
    " 0 R /F4 " +
    fontIds.cjk.type0 +
    " 0 R >> /XObject<< /Im1 " +
    imageId +
    " 0 R >> >> >>endobj\n";
  streams.forEach(function (stream, idx) {
    objects[pageIds[idx] - 1] =
      pageIds[idx] +
      " 0 obj<< /Type /Page /Parent " +
      pagesId +
      " 0 R /MediaBox [0 0 595 842] /Contents " +
      contentIds[idx] +
      " 0 R" +
      pageResources;
    objects[contentIds[idx] - 1] =
      contentIds[idx] +
      " 0 obj<< /Length " +
      Buffer.byteLength(stream, "utf8") +
      " >>stream\n" +
      stream +
      "\nendstream\nendobj\n";
  });
  objects[imageId - 1] = Buffer.concat([
    Buffer.from(
      imageId +
        " 0 obj<< /Type /XObject /Subtype /Image /Width " +
        LOGO_SIZE.width +
        " /Height " +
        LOGO_SIZE.height +
        " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
        LOGO.length +
        " >>stream\n",
      "utf8"
    ),
    LOGO,
    Buffer.from("\nendstream\nendobj\n", "utf8")
  ]);

  const fontNames = {
    latin: "HAVKARLatin",
    arabic: "HAVKARArabic",
    deva: "HAVKARDeva",
    cjk: "HAVKARCJK"
  };
  ["latin", "arabic", "deva", "cjk"].forEach(function (key) {
    const font = FONTS[key];
    const ids = fontIds[key];
    const gids = usedGlyphs[key];
    const uni = toUnicodeCmap(font, gids);
    objects[ids.type0 - 1] =
      ids.type0 +
      " 0 obj<< /Type /Font /Subtype /Type0 /BaseFont /" +
      fontNames[key] +
      " /Encoding /Identity-H /DescendantFonts [" +
      ids.cid +
      " 0 R] /ToUnicode " +
      ids.uni +
      " 0 R >>endobj\n";
    objects[ids.cid - 1] =
      ids.cid +
      " 0 obj<< /Type /Font /Subtype /CIDFontType2 /BaseFont /" +
      fontNames[key] +
      " /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor " +
      ids.desc +
      " 0 R /DW 500 /W [" +
      widthsArray(font, gids) +
      "] /CIDToGIDMap /Identity >>endobj\n";
    objects[ids.desc - 1] =
      ids.desc +
      " 0 obj<< /Type /FontDescriptor /FontName /" +
      fontNames[key] +
      " /Flags 32 /FontBBox [-200 -200 1200 900] /ItalicAngle 0 /Ascent " +
      Math.round((font.ascent * 1000) / font.unitsPerEm) +
      " /Descent " +
      Math.round((font.descent * 1000) / font.unitsPerEm) +
      " /CapHeight 700 /StemV 80 /FontFile2 " +
      ids.file +
      " 0 R >>endobj\n";
    objects[ids.file - 1] = Buffer.concat([
      Buffer.from(
        ids.file +
          " 0 obj<< /Length " +
          font.buf.length +
          " /Length1 " +
          font.buf.length +
          " >>stream\n",
        "utf8"
      ),
      font.buf,
      Buffer.from("\nendstream\nendobj\n", "utf8")
    ]);
    objects[ids.uni - 1] =
      ids.uni +
      " 0 obj<< /Length " +
      Buffer.byteLength(uni, "utf8") +
      " >>stream\n" +
      uni +
      "\nendstream\nendobj\n";
  });

  const chunks = [Buffer.from("%PDF-1.4\n", "utf8")];
  const offsets = [0];
  objects.forEach(function (obj) {
    offsets.push(chunks.reduce(function (n, c) { return n + c.length; }, 0));
    chunks.push(Buffer.isBuffer(obj) ? obj : Buffer.from(obj, "utf8"));
  });
  const body = Buffer.concat(chunks);
  let xref = "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    xref += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  xref +=
    "trailer<< /Size " +
    (objects.length + 1) +
    " /Root 1 0 R >>\nstartxref\n" +
    body.length +
    "\n%%EOF\n";
  return Buffer.concat([body, Buffer.from(xref, "utf8")]);
}

function documentedDescription(doc, lang) {
  const items = Array.isArray(doc && doc.line_items) ? doc.line_items : [];
  const first = items[0] && items[0].description ? String(items[0].description).trim() : "";
  if (!first) return "";
  if (!lang) return first;
  return translatePaymentDescription(first, lang);
}

function recordedRole(doc) {
  const meta = (doc && doc.metadata) || {};
  const role = meta.accounting_role || doc.accounting_role || "";
  return String(role || "").trim();
}

function sellerValue(doc, key, fallback) {
  const value = doc && doc[key] ? String(doc[key]).trim() : "";
  return value || fallback;
}

function buildReceiptPdf(doc, opts) {
  const input = doc || {};
  const lang = normalizeLang((opts && opts.lang) || "it");
  const t = receiptStrings(lang);
  const rtl = isRtl(lang);
  const kind = String(input.document_kind || "payment_receipt");
  const description = documentedDescription(input, lang);
  const role = recordedRole(input);
  const ops = [];
  ops.push("0.08 0.42 0.18 rg");
  ops.push("0 792 595 50 re f");
  ops.push("q 42 0 0 42 28 796 cm /Im1 Do Q");
  const texts = [];
  function add(text, x, y, size, rightAlign) {
    texts.push(text);
    drawText(ops, text, rightAlign ? x : x, y, size, Boolean(rightAlign));
  }
  ops.push("1 1 1 rg");
  add(t.receipt_title, rtl ? 567 : 82, 816, 15, rtl);
  wrapText(t.not_tax_invoice, 8, 470).forEach(function (line, idx) {
    add(line, rtl ? 567 : 82, 800 - idx * 10, 8, rtl);
  });
  ops.push("0.06 0.16 0.10 rg");
  let y = 740;
  function row(label, value) {
    add(label, rtl ? 567 : 40, y, 10, rtl);
    const lines = wrapText(value, 11, rtl ? 300 : 320);
    lines.forEach(function (line, idx) {
      const valueRtl = rtl && /[\u0600-\u06FF]/.test(line);
      if (rtl) add(line, 430, y - idx * 14, 11, true);
      else add(line, 230, y - idx * 14, 11, false);
    });
    y -= Math.max(22, lines.length * 14 + 8);
  }
  row(t.document_number, String(input.document_number || "—"));
  row(t.issue_date, String(input.issue_date || "—"));
  row(
    t.amount,
    "€" + euros(input.amount_cents) + " " + String(input.currency || "EUR")
  );
  row(t.description, description || t.missing_description);
  row(
    t.seller,
    sellerValue(input, "seller_legal_name", "HAVKAR DI JALILNIA AMIR")
  );
  row(
    t.address,
    sellerValue(
      input,
      "seller_address",
      "VIA FRANCESCO ANTONIO LUCIFERO 40, 88900 CROTONE (KR), ITALIA"
    )
  );
  row(t.rea, sellerValue(input, "seller_rea", "KR-234170"));
  if (input.seller_partita_iva) {
    row(t.partita_iva, String(input.seller_partita_iva));
  }
  row(
    t.status,
    String(input.status || "") === "issued" ? t.issued : String(input.status || "—")
  );
  if (input.payment_reference) {
    row(t.payment_reference, String(input.payment_reference));
  }
  if (role) {
    row(t.accounting_role, role);
  } else {
    add(t.role_unrecorded, rtl ? 567 : 40, y, 9, rtl);
    y -= 18;
  }
  wrapText(t.trace_note, 9, 500).forEach(function (line) {
    add(line, rtl ? 567 : 40, y, 9, rtl);
    y -= 13;
  });
  if (kind === "tax_invoice") {
    add("Fattura fiscale solo con emissione legale attiva.", 40, y, 9, false);
  }
  const used = collectUsedGlyphs(texts);
  return buildPdf(ops.join("\n"), used);
}

function buildOwnerReportPdf(summary, documents) {
  const docs = Array.isArray(documents) ? documents : [];
  const snap = summary || {};
  const docsSummary = snap.documents || {};
  const journalCount = pickCount(snap, ["journal_entry_count", "journal_entries"]);
  const receiptCount =
    pickCount(snap, ["receipt_count"]) || Number(docsSummary.receipts || 0);
  const taxInvoiceCount =
    pickCount(snap, ["tax_invoice_count"]) || Number(docsSummary.tax_invoices || 0);
  const ledgerRevenue = pickCents(snap, [
    "ledger_revenue_credits_cents",
    "havkar_revenue_credits_cents",
    "revenue_credits_cents",
    "revenue_credit_cents"
  ]);
  const commercialRevenue = pickCents(snap, [
    "commercial_revenue_cents",
    "revenue_credit_cents"
  ]);
  const ownerTestRevenue = pickCents(snap, ["owner_test_revenue_cents"]);
  const expenseDebits = pickCents(snap, [
    "expenses_debits_cents",
    "expense_debits_cents",
    "expense_debit_cents"
  ]);
  const feeCents = pickCents(snap, ["processor_fees_cents", "fee_cents"]);
  const refundCents = pickCents(snap, ["refunds_cents", "refund_cents"]);
  const sellerLiability = pickCents(snap, [
    "flow_through_liability_cents",
    "seller_liability_credit_cents",
    "seller_payables_credit_cents"
  ]);
  const commercialNet = pickCents(snap, ["commercial_net_cents", "net_cents"]);
  const unreconciled = pickCount(snap, ["unreconciled_count"]);
  const sdiSubmit =
    snap.sdi_live_submit === true ||
    (snap.sdi_path && snap.sdi_path.sdi_live_submit_available === true)
      ? "ON"
      : "OFF";
  const fingerprint = String(snap.snapshot_fingerprint || "n/a");
  const matched = pickCount(snap, ["matched_count"]);
  const exceptions = pickCount(snap, [
    "exception_count",
    "duplicate_exception_count"
  ]);
  const adjusting = pickCount(snap, ["adjusting_reversal_count"]);
  const lines = [
    "HAVKAR — RAPPORTO FINANZIARIO PER IL COMMERCIALISTA",
    "Riepilogo contabile interno. Non è una fattura fiscale.",
    "Generato: " + String(snap.generated_at || new Date().toISOString()),
    "Impronta snapshot: " + fingerprint,
    "Fonte: " + String(snap.source_of_truth || "buildAccountingSnapshot"),
    "Periodo da: " + String((snap.period && snap.period.from) || snap.from || "tutto"),
    "Periodo a: " + String((snap.period && snap.period.to) || snap.to || "tutto"),
    "Base date registrazioni: occurred_at",
    "Base date documenti: issue_date",
    "Valuta: EUR",
    "Registrazioni di giornale: " + String(journalCount),
    "Abbinate: " + String(matched) + " | Eccezioni duplicate conservate: " + String(exceptions),
    "Storni di rettifica: " + String(adjusting),
    "Ricevute di pagamento: " + String(receiptCount),
    "Ricevute di prova: " +
      String(
        pickCount(snap, ["owner_test_receipt_count", "test_document_count"]) ||
          Number(docsSummary.owner_test_receipts || docsSummary.test_documents || 0)
      ),
    "Fatture fiscali: " + String(taxInvoiceCount),
    "Voci non riconciliate: " + String(unreconciled),
    "Ricavi di libro: EUR " + euros(ledgerRevenue),
    "Ricavi commerciali (esclusi test titolare): EUR " + euros(commercialRevenue),
    "Ricavi test/verifica titolare (non commerciali): EUR " + euros(ownerTestRevenue),
    "Spese: EUR " + euros(expenseDebits),
    "Commissioni processore: EUR " + euros(feeCents),
    "Rimborsi: EUR " + euros(refundCents),
    "Passivita di transito: EUR " + euros(sellerLiability),
    "Netto commerciale: EUR " + euros(commercialNet),
    "Invio vivo SdI: " + (sdiSubmit === "ON" ? "ACCESO" : "SPENTO"),
    "I duplicati restano come eccezione e storno. Non vengono cancellati."
  ];
  const pages = [];
  let ops = [];
  const texts = [];
  function add(text, x, y, size) {
    texts.push(text);
    drawText(ops, text, x, y, size, false);
  }
  function flushPage() {
    pages.push(ops.join("\n"));
    ops = [];
  }
  function startContinuationPage() {
    flushPage();
    ops.push("0.06 0.16 0.10 rg");
    add("Documenti", 40, 800, 11);
    return 784;
  }
  ops.push("0.08 0.42 0.18 rg");
  ops.push("0 792 595 50 re f");
  ops.push("q 42 0 0 42 28 796 cm /Im1 Do Q");
  ops.push("1 1 1 rg");
  add(lines[0], 82, 812, 13);
  add(lines[1], 82, 796, 9);
  ops.push("0.06 0.16 0.10 rg");
  let y = 740;
  lines.slice(2).forEach(function (line) {
    wrapText(line, 10, 515).forEach(function (part) {
      add(part, 40, y, 10);
      y -= 14;
    });
  });
  y -= 8;
  add("Documenti", 40, y, 11);
  y -= 16;
  docs.forEach(function (d) {
    const desc = documentedDescription(d);
    const docClass =
      d.document_class === "test" ||
      ((d.metadata || {}).owner_test === true) ||
      /HAS164-TEST|TEST-DOC/i.test(String(d.document_number || ""))
        ? "TEST"
        : "RECORDED";
    const line =
      String(d.document_number || "") +
      " | " +
      docClass +
      " | " +
      String(d.issue_date || "") +
      " | EUR " +
      (d.amount_cents != null ? euros(d.amount_cents) : "n/d") +
      (desc ? " | " + desc : "");
    const parts = wrapText(line, 9, 515);
    if (y - parts.length * 12 < 40) {
      y = startContinuationPage();
    }
    parts.forEach(function (part) {
      add(part, 40, y, 9);
      y -= 12;
    });
  });
  flushPage();
  const used = collectUsedGlyphs(texts);
  return buildPdf(pages[0], used, pages.slice(1));
}

function buildContentStream(lines) {
  const ops = ["BT", "/F1 11 Tf", "14 TL", "50 780 Td"];
  (lines || []).forEach(function (line, idx) {
    if (idx === 0) ops.push("(" + pdfEscape(line) + ") Tj");
    else ops.push("T* (" + pdfEscape(line) + ") Tj");
  });
  ops.push("ET");
  return ops.join("\n");
}

function wrapPdf(contentStream) {
  return buildPdf(String(contentStream || ""), {
    latin: new Set([0]),
    arabic: new Set([0]),
    deva: new Set([0]),
    cjk: new Set([0])
  });
}

module.exports = {
  buildReceiptPdf,
  documentedDescription,
  buildOwnerReportPdf,
  buildContentStream,
  wrapPdf,
  euros,
  pickCents
};
