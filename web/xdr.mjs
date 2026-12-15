// The smallest honest slice of Stellar XDR this page needs, and no more.
//
// To read a Soroban contract without a wallet you hand the RPC an
// *unsigned* transaction envelope that invokes a read-only function,
// and `simulateTransaction` runs it against the current ledger without
// submitting anything. That takes two things: encoding one invoke
// envelope, and decoding the SCVal that comes back. Both are specified
// in the Stellar XDR definitions (Stellar-transaction.x,
// Stellar-contract.x); this file implements exactly those shapes, so
// the page runs on a stock Node with zero dependencies.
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
  return Buffer.from(out);
}

function base32Encode(buf) {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

// CRC-16/XModem, the strkey checksum.
function crc16(buf) {
  let crc = 0;
  for (const byte of buf) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++)
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function decodeStrkey(text) {
  const raw = base32Decode(text);
  const body = raw.subarray(0, -2);
  if (crc16(body) !== raw.readUInt16LE(raw.length - 2))
    throw new Error(`strkey checksum mismatch: ${text}`);
  return { version: body[0], payload: body.subarray(1) };
}

export function encodeStrkey(version, payload) {
  const body = Buffer.concat([Buffer.from([version]), payload]);
  const tail = Buffer.alloc(2);
  tail.writeUInt16LE(crc16(body));
  return base32Encode(Buffer.concat([body, tail]));
}

// --- encoding ---------------------------------------------------------

const i32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };
const i64 = (n) => { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(n)); return b; };

function xdrString(text) {
  const bytes = Buffer.from(text);
  const padding = Buffer.alloc((4 - (bytes.length % 4)) % 4);
  return Buffer.concat([u32(bytes.length), bytes, padding]);
}

export const scvU64 = (n) => Buffer.concat([i32(5), u64(n)]); // SCV_U64

/**
 * An unsigned TransactionEnvelope invoking `functionName(args)` on a
 * contract, for RPC simulation only. `sourceAccount` is any existing
 * public account; the sequence number is 0 and the signature list is
 * empty, because a simulation is never submitted and never signed.
 */
export function invokeEnvelope({ sourceAccount, contractId, functionName, args = [] }) {
  const source = decodeStrkey(sourceAccount).payload;
  const contract = decodeStrkey(contractId).payload;
  const invoke = Buffer.concat([
    i32(0),            // HOST_FUNCTION_TYPE_INVOKE_CONTRACT
    i32(1), contract,  // SC_ADDRESS_TYPE_CONTRACT + hash
    xdrString(functionName),
    u32(args.length), ...args,
  ]);
  const operation = Buffer.concat([
    u32(0),            // no operation source account
    i32(24),           // INVOKE_HOST_FUNCTION
    invoke,
    u32(0),            // no auth entries: a view needs nobody's permission
  ]);
  const transaction = Buffer.concat([
    i32(0), source,    // MuxedAccount: KEY_TYPE_ED25519
    u32(100),          // fee (irrelevant to a simulation)
    i64(0),            // sequence number
    i32(0),            // PRECOND_NONE
    i32(0),            // MEMO_NONE
    u32(1), operation,
    i32(0),            // transaction ext
  ]);
  return Buffer.concat([i32(2), transaction, u32(0)]).toString("base64");
}

// --- decoding ---------------------------------------------------------

class Reader {
  constructor(buf) { this.buf = buf; this.offset = 0; }
  take(n) { const v = this.buf.subarray(this.offset, this.offset + n); this.offset += n; return v; }
  i32() { return this.take(4).readInt32BE(); }
  u32() { return this.take(4).readUInt32BE(); }
  u64() { return this.take(8).readBigUInt64BE(); }
  i64() { return this.take(8).readBigInt64BE(); }
  string() {
    const n = this.u32();
    const bytes = this.take(n);
    this.take((4 - (n % 4)) % 4);
    return bytes.toString();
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
    case 16: return r.u32() ? Array.from({ length: r.u32() }, () => readScVal(r)) : [];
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
  const reader = new Reader(Buffer.from(base64, "base64"));
  const value = readScVal(reader);
  if (reader.offset !== reader.buf.length)
    throw new Error("trailing bytes after SCVal");
  return value;
}
