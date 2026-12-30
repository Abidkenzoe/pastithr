// The smallest honest slice of Stellar XDR this page needs, and no more.
//
// To read a Soroban contract without a wallet you hand the RPC an
// *unsigned* transaction envelope that invokes a read-only function,
// and `simulateTransaction` runs it against the current ledger without
// submitting anything. That takes two things: encoding one invoke
// envelope, and decoding the SCVal that comes back. Both are specified
// in the Stellar XDR definitions (Stellar-transaction.x,
// Stellar-contract.x); this file implements exactly those shapes, so
// the page runs in any browser with zero dependencies — the official
// testnet RPC sends CORS headers, so no server of ours sits between
// the reader and the chain.
//
// Nothing here can sign. There is no key material anywhere in this
// project, and the envelope below carries an empty signature list.

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Decode(text) {
  let bits = 0, value = 0;
  const out = [];
  for (const ch of text.replace(/=+$/, "")) {
    const digit = BASE32.indexOf(ch);
    if (digit < 0) throw new Error(`invalid strkey character ${ch}`);
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Uint8Array.from(out);
}

function base32Encode(bytes) {
  let bits = 0, value = 0, out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

// CRC-16/XModem, the strkey checksum.
function crc16(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++)
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function decodeStrkey(text) {
  const raw = base32Decode(text);
  const body = raw.subarray(0, -2);
  const checksum = raw[raw.length - 2] | (raw[raw.length - 1] << 8);
  if (crc16(body) !== checksum)
    throw new Error(`strkey checksum mismatch: ${text}`);
  return { version: body[0], payload: body.subarray(1) };
}

export function encodeStrkey(version, payload) {
  const body = concat([Uint8Array.of(version), payload]);
  const sum = crc16(body);
  return base32Encode(concat([body, Uint8Array.of(sum & 0xff, sum >> 8)]));
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text) {
  const binary = atob(text);
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
}

// --- encoding ---------------------------------------------------------

function i32(n) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt32(0, n);
  return b;
}
function u32(n) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n);
  return b;
}
function u64(n) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(n));
  return b;
}
function i64(n) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigInt64(0, BigInt(n));
  return b;
}

function xdrString(text) {
  const bytes = new TextEncoder().encode(text);
  const padding = new Uint8Array((4 - (bytes.length % 4)) % 4);
  return concat([u32(bytes.length), bytes, padding]);
}

export const scvU64 = (n) => concat([i32(5), u64(n)]); // SCV_U64

/**
 * An unsigned TransactionEnvelope invoking `functionName(args)` on a
 * contract, for RPC simulation only. `sourceAccount` is any existing
 * public account; the sequence number is 0 and the signature list is
 * empty, because a simulation is never submitted and never signed.
 */
export function invokeEnvelope({ sourceAccount, contractId, functionName, args = [] }) {
  const source = decodeStrkey(sourceAccount).payload;
  const contract = decodeStrkey(contractId).payload;
  const invoke = concat([
    i32(0),            // HOST_FUNCTION_TYPE_INVOKE_CONTRACT
    i32(1), contract,  // SC_ADDRESS_TYPE_CONTRACT + hash
    xdrString(functionName),
    u32(args.length), ...args,
  ]);
  const operation = concat([
    u32(0),            // no operation source account
    i32(24),           // INVOKE_HOST_FUNCTION
    invoke,
    u32(0),            // no auth entries: a view needs nobody's permission
  ]);
  const transaction = concat([
    i32(0), source,    // MuxedAccount: KEY_TYPE_ED25519
    u32(100),          // fee (irrelevant to a simulation)
    i64(0),            // sequence number
    i32(0),            // PRECOND_NONE
    i32(0),            // MEMO_NONE
    u32(1), operation,
    i32(0),            // transaction ext
  ]);
  return toBase64(concat([i32(2), transaction, u32(0)]));
}

// --- decoding ---------------------------------------------------------

class Reader {
  constructor(bytes) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.offset = 0;
  }
  take(n) { const v = this.bytes.subarray(this.offset, this.offset + n); this.offset += n; return v; }
  i32() { const v = this.view.getInt32(this.offset); this.offset += 4; return v; }
  u32() { const v = this.view.getUint32(this.offset); this.offset += 4; return v; }
  u64() { const v = this.view.getBigUint64(this.offset); this.offset += 8; return v; }
  i64() { const v = this.view.getBigInt64(this.offset); this.offset += 8; return v; }
  string() {
    const n = this.u32();
    const bytes = this.take(n);
    this.take((4 - (n % 4)) % 4);
    return new TextDecoder().decode(bytes);
  }
}

// SCVal -> plain JS. 64/128-bit integers stay BigInt so stroops are
// never rounded by a float; addresses come back as strkeys; a Soroban
// struct is a map, a unit enum variant is a one-element vec, and
// Option::None is void.
function readScVal(r) {
  const type = r.i32();
  switch (type) {
    case 0: return r.i32() !== 0;              // bool
    case 1: return null;                       // void
    case 2: { const kind = r.i32(); return { error: kind, code: r.u32() }; }
    case 3: return r.u32();
    case 4: return r.i32();
    case 5: case 7: case 8: return r.u64();   // u64, timepoint, duration
    case 6: return r.i64();
    case 9: return (r.u64() << 64n) | r.u64(); // u128
    case 10: return (r.i64() << 64n) | r.u64(); // i128
    case 13: { const n = r.u32(); const b = r.take(n); r.take((4 - (n % 4)) % 4); return b; }
    case 14: case 15: return r.string();       // string, symbol
    case 16: {
      if (!r.u32()) return [];
      return Array.from({ length: r.u32() }, () => readScVal(r));
    }
    case 17: {
      if (!r.u32()) return {};
      const map = {};
      for (let i = r.u32(); i > 0; i--) map[readScVal(r)] = readScVal(r);
      return map;
    }
    case 18: {                                 // address
      const kind = r.i32();
      if (kind === 0) { r.i32(); return encodeStrkey(48, r.take(32)); }  // G...
      if (kind === 1) return encodeStrkey(16, r.take(32));               // C...
      throw new Error(`unsupported SCAddress type ${kind}`);
    }
    default:
      throw new Error(`unsupported SCVal type ${type}`);
  }
}

export function decodeScVal(base64) {
  const bytes = fromBase64(base64);
  const reader = new Reader(bytes);
  const value = readScVal(reader);
  if (reader.offset !== bytes.length)
    throw new Error("trailing bytes after SCVal");
  return value;
}
