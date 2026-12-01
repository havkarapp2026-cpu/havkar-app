"use strict";

/**
 * Minimal ZIP (store-only) writer — no external dependency.
 * Produces a real application/zip buffer for Owner accountant packs.
 */

function crcTable() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = crcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function u16(n) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n >>> 0, 0);
  return b;
}

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0, 0);
  return b;
}

function toBuffer(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  return Buffer.from(String(value == null ? "" : value), "utf8");
}

/**
 * @param {Record<string, string|Buffer|Uint8Array>} files
 * @returns {Buffer}
 */
function buildZipBuffer(files) {
  const names = Object.keys(files || {});
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  names.forEach(function (name) {
    const rawName = Buffer.from(String(name), "utf8");
    const data = toBuffer(files[name]);
    const crc = crc32(data);
    const size = data.length;

    const local = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(size),
      u32(size),
      u16(rawName.length),
      u16(0),
      rawName,
      data
    ]);

    const central = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x01, 0x02]),
      u16(20),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(size),
      u32(size),
      u16(rawName.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      rawName
    ]);

    localParts.push(local);
    centralParts.push(central);
    offset += local.length;
  });

  const centralDir = Buffer.concat(centralParts);
  const end = Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x05, 0x06]),
    u16(0),
    u16(0),
    u16(names.length),
    u16(names.length),
    u32(centralDir.length),
    u32(offset),
    u16(0)
  ]);

  return Buffer.concat(localParts.concat([centralDir, end]));
}

module.exports = {
  buildZipBuffer,
  crc32
};
