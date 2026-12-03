import { once } from "node:events";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("../src/hsp.js", async (real) => ({
  ...(await real<typeof import("../src/hsp.js")>()),
  connect: async () => {
    throw new Error("no HSP in tests");
  },
}));

Object.assign(process.env, {
  HSP_MERCHANT: "AlphaProof",
  HSP_PAY_TO: "0x0000000000000000000000000000000000000002",
  SIGNAL_PORT: "0",
  SIGNAL_HOST: "",
  LOG_ADDRESS: "0x0000000000000000000000000000000000000001",
  DRY_RUN: "1",
  CHAIN_ID: "133",
  POOL_ADDRESS: "0x0000000000000000000000000000000000000003",
});

const { server, limiter } = await import("../src/sell.js");
if (!server.listening) await once(server, "listening");
const { address, port } = server.address() as AddressInfo;
afterAll(() => new Promise((r) => server.close(r)));

function send(method: string, path: string, body?: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: Record<string, unknown>; body: string }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body: text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

describe("seller", () => {
  it("binds to 127.0.0.1 unless SIGNAL_HOST is set", () => {
    expect(address).toBe("127.0.0.1");
  });

  it("refuses a body over 1 KB and chunked bodies", async () => {
    expect((await send("POST", "/signal/order", "x".repeat(1025))).status).toBe(413);
    expect((await send("POST", "/signal/order", "x", { "transfer-encoding": "chunked" })).status).toBe(413);
  });

  it("serves only POST /signal/order and GET /signal/:id, with no CORS headers", async () => {
    for (const [method, path] of [["GET", "/signal/order/x"], ["PUT", "/signal/f1"], ["DELETE", "/"], ["OPTIONS", "/signal/order"]]) {
      const r = await send(method, path, undefined, { origin: "https://evil.example" });
      expect(r.status).toBe(404);
      expect(r.headers["access-control-allow-origin"]).toBeUndefined();
    }
  });

  it("returns a generic error when HSP fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await send("POST", "/signal/order");
    expect(r.status).toBe(502);
    expect(JSON.parse(r.body)).toEqual({ error: "upstream error" });
    err.mockRestore();
  });

  it("rate limits each IP", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await send("GET", "/signal/unknown")).status);
    expect(codes).toContain(429);
    expect(codes.at(-1)).toBe(429);
  });
});

describe("limiter", () => {
  it("allows 10 a minute per IP and refills over time", () => {
    let t = 0;
    const allow = limiter(10, 60_000, () => t);
    for (let i = 0; i < 10; i++) expect(allow("a")).toBe(true);
    expect(allow("a")).toBe(false);
    expect(allow("b")).toBe(true);
    t += 6_000;
    expect(allow("a")).toBe(true);
    expect(allow("a")).toBe(false);
    t += 600_000;
    for (let i = 0; i < 10; i++) expect(allow("a")).toBe(true);
    expect(allow("a")).toBe(false);
  });
});
