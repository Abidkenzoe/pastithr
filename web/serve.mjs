// Local preview of the static PastiTHR page in ../docs.
//
//   node web/serve.mjs            # then open http://localhost:8787
//
// The page itself needs no server: docs/ is plain static files, the
// browser reads the testnet contract directly from the official RPC
// (which sends CORS headers), and the THR calculator runs locally.
// This file only exists so the same page can be previewed offline of
// any hosting, on stock Node 20+ with zero dependencies. Publishing
// is GitHub Pages from the docs/ folder; see README.md.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 8787);
const DOCS_DIR = fileURLToPath(new URL("../docs/", import.meta.url));
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const name = url.pathname === "/"
    ? "index.html"
    : normalize(url.pathname).replace(/^[/\\]+/, "");
  if (name.includes("..") || !TYPES[extname(name)]) {
    res.writeHead(404);
    return res.end("not found");
  }
  try {
    const body = await readFile(join(DOCS_DIR, name));
    res.writeHead(200, { "Content-Type": TYPES[extname(name)] });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});

server.listen(PORT, () => {
  console.log(`PastiTHR static preview: http://localhost:${PORT}`);
  console.log("The page reads Stellar testnet directly from your browser.");
});
