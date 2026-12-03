import { describe, expect, it, vi } from "vitest";
import { verifyTypedData } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { check, expired, order, paid, pay, payer, requote, tools, HspError, TOOLS, type Mcp, type Schema } from "../src/hsp.js";

const KEY = generatePrivateKey();
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: "object", properties, required });
const str: Schema = { type: "string" };

const SCHEMAS: Record<string, Schema> = {
  get_chain_config: obj({}),
  create_order: obj(
    {
      merchant_name: str,
      pay_to: str,
      cart_mandate: obj({
        amount: obj({ currency: str, value: { type: "number" } }),
        method_data: { type: "array", items: obj({ supported_methods: { type: "array", items: str }, data: obj({ x402Version: { type: "integer" }, network: str, token: str }) }) },
      }),
    },
    ["merchant_name", "pay_to", "cart_mandate"],
  ),
  get_order: obj({ flow_id: str }),
  prepare_payment: obj({ flow_id: str, payer_address: str }, ["flow_id"]),
  finalize_payment: obj({ signature: str, payment_payload: {}, payment_mandate_contents: {}, cart_hash: str }, ["signature", "cart_hash"]),
  estimate_fee: obj({ flow_id: str }),
  submit_payment: obj({ payment_mandate_json: {} }, ["payment_mandate_json"]),
  query_payment: obj({ flow_id: str, payment_request_id: str, expected_merchant_name: str }, ["expected_merchant_name"]),
};

const EIP712 = {
  domain: { name: "HSP", version: "1", chainId: 133 },
  types: {
    EIP712Domain: [
      { name: "name", type: "string" },
      { name: "version", type: "string" },
      { name: "chainId", type: "uint256" },
    ],
    Payment: [
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
    ],
  },
  primaryType: "Payment",
  message: { to: "0x0000000000000000000000000000000000000002", value: "1000000" },
};

function mock(handlers: Record<string, (a: any) => unknown>, names: readonly string[] = TOOLS) {
  const calls: { name: string; args: any }[] = [];
  const client = {
    listTools: async () => ({ tools: names.map((name) => ({ name, inputSchema: SCHEMAS[name] })) }),
    callTool: async ({ name, arguments: args }: { name: string; arguments: any }) => {
      calls.push({ name, args });
      try {
        return { content: [{ type: "text", text: JSON.stringify(handlers[name]?.(args) ?? {}) }] };
      } catch (e) {
        return { isError: true, content: [{ type: "text", text: (e as Error).message }] };
      }
    },
  } as unknown as Mcp;
  return { client, calls, names: () => calls.map((c) => c.name) };
}

const quote = (expires = Date.now() + 300_000) => ({
  eip712: EIP712,
  cart_hash: "0xcart",
  token_total_raw: "1000000",
  quote_expires_at: expires,
  payment_payload: { p: 1 },
  payment_mandate_contents: { m: 1 },
});

const io = (answers: string[]) => {
  const shown: any[] = [];
  return {
    shown,
    io: { ask: async () => answers.shift() === "yes", show: (w: object) => shown.push(w), sleep: async () => {}, every: 0, tries: 5 },
  };
};

describe("tools", () => {
  it("stops when the server lacks a tool", async () => {
    const { client } = mock({}, TOOLS.filter((t) => t !== "submit_payment"));
    await expect(tools(client)).rejects.toThrow(/missing tools: submit_payment/);
  });

  it("sends only fields in the live schema and throws on tool errors", async () => {
    const m = mock({ get_order: () => ({ ok: 1 }), estimate_fee: () => { throw new Error("code 30043 quote expired"); } });
    const call = await tools(m.client);
    expect(await call("get_order", { flow_id: "f1", made_up: 1 })).toEqual({ ok: 1 });
    expect(m.calls[0].args).toEqual({ flow_id: "f1" });
    const err = await call("estimate_fee", {}).catch((e) => e);
    expect(err).toBeInstanceOf(HspError);
    expect(requote(err)).toBe(true);
    await expect(call("prepare_payment", {})).rejects.toThrow(/missing flow_id/);
  });

  it("refuses nested fields and types the schema does not list", () => {
    expect(() => check(SCHEMAS.create_order, { merchant_name: "m", pay_to: "0x", cart_mandate: { amount: {}, extra: 1 } }, "o")).toThrow(/extra: not in the live schema/);
    expect(() => check(SCHEMAS.create_order, { merchant_name: 1, pay_to: "0x", cart_mandate: {} }, "o")).toThrow(/wants string, got integer/);
  });
});

describe("seller", () => {
  it("builds a 1 USD x402 order from get_chain_config", async () => {
    const m = mock({
      get_chain_config: () => ({ network: "hashkey-testnet", token: "0xusdc" }),
      create_order: () => ({ flow_id: "f1", payment_request_id: "r1", payment_url: "https://pay" }),
    });
    const o = await order(await tools(m.client), "AlphaProof", "0x0000000000000000000000000000000000000002");
    expect(o.flow_id).toBe("f1");
    expect(m.calls[1].args).toEqual({
      merchant_name: "AlphaProof",
      pay_to: "0x0000000000000000000000000000000000000002",
      cart_mandate: {
        amount: { currency: "USD", value: 1 },
        method_data: [{ supported_methods: ["https://www.x402.org/"], data: { x402Version: 2, network: "hashkey-testnet", token: "0xusdc" } }],
      },
    });
  });

  it("serves the call only on a safe status with verified attribution", () => {
    expect(paid({ status: "payment-safe", attribution_verified: true })).toBe(true);
    expect(paid({ status: "payment-finalized", attribution_verified: true })).toBe(true);
    expect(paid({ status: "payment-finalized", attribution_verified: false })).toBe(false);
    expect(paid({ status: "payment-included", attribution_verified: true })).toBe(false);
  });
});

describe("buyer", () => {
  const who = payer(KEY);

  it("signs nothing without a typed yes", async () => {
    const m = mock({ prepare_payment: quote, query_payment: () => ({}) });
    const sign = vi.spyOn(who, "sign");
    const t = io(["y"]);
    expect(await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, t.io)).toEqual({ status: "stopped-before-sign" });
    expect(sign).not.toHaveBeenCalled();
    expect(m.names()).not.toContain("finalize_payment");
    expect(t.shown[0]).toMatchObject({ step: "prepare", pay_to: EIP712.message.to, payer: who.address, token_total_raw: "1000000" });
  });

  it("does not submit without a second yes", async () => {
    const m = mock({ prepare_payment: quote, finalize_payment: () => ({ payment_mandate_json: "{}" }), query_payment: () => ({}) });
    expect((await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, io(["yes", "no"]).io)).status).toBe("stopped-before-submit");
    expect(m.names()).not.toContain("submit_payment");
  });

  it("signs the eip712, requotes on 30043, submits once and polls to payment-safe", async () => {
    let finalizes = 0;
    let polls = 0;
    const m = mock({
      prepare_payment: quote,
      finalize_payment: (a) => {
        if (++finalizes === 1) throw new Error("error 30043: quote expired");
        return { payment_mandate_json: JSON.stringify({ sig: a.signature }) };
      },
      submit_payment: () => ({ flow_id: "f1" }),
      query_payment: () => (polls++ === 0 ? {} : polls < 3 ? { status: "payment-submitted" } : { status: "payment-safe", attribution_verified: true, payment: { tx_signature: "0xtx" } }),
    });
    const r = await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, io(["yes", "yes", "yes"]).io);
    expect(paid(r)).toBe(true);
    expect(m.names().filter((n) => n === "prepare_payment")).toHaveLength(2);
    expect(m.names().filter((n) => n === "submit_payment")).toHaveLength(1);
    expect(m.names()).not.toContain("create_order");
    const fin = m.calls.find((c) => c.name === "finalize_payment")!.args;
    expect(fin.cart_hash).toBe("0xcart");
    const { EIP712Domain: _, ...types } = EIP712.types;
    expect(await verifyTypedData({ address: who.address, domain: EIP712.domain, types, primaryType: "Payment", message: EIP712.message as any, signature: fin.signature })).toBe(true);
  });

  it("requotes an expired quote instead of signing it", async () => {
    let n = 0;
    const m = mock({ prepare_payment: () => quote(++n === 1 ? Date.now() - 1 : Date.now() + 300_000), query_payment: () => ({}) });
    await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, io(["yes", "no"]).io);
    expect(m.names().filter((x) => x === "prepare_payment")).toHaveLength(2);
    expect(m.names()).not.toContain("finalize_payment");
  });

  it("only polls an order already submitted and stops on failure", async () => {
    let n = 0;
    const m = mock({ query_payment: () => ({ status: n++ === 0 ? "payment-processing" : "payment-failed" }) });
    expect((await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, io([]).io)).status).toBe("payment-failed");
    expect(m.names()).toEqual(["query_payment", "query_payment"]);
  });

  it("shows a failed resume check before asking to sign", async () => {
    const m = mock({ prepare_payment: quote, query_payment: () => { throw new Error("rate limited"); } });
    const t = io(["no"]);
    await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, t.io);
    expect(t.shown[0]).toMatchObject({ step: "resume-check", error: "query_payment: rate limited" });
    expect(t.shown[1]).toMatchObject({ step: "prepare" });
  });

  it("gives up polling without a new order", async () => {
    const m = mock({ query_payment: () => ({ status: "payment-processing" }) });
    expect((await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, io([]).io)).status).toBe("poll-timeout");
    expect(m.names().every((x) => x === "query_payment")).toBe(true);
  });
});

describe("expired", () => {
  it("reads seconds, milliseconds and ISO times", () => {
    expect(expired(1_000, 2_000_000)).toBe(true);
    expect(expired(Date.now() + 60_000)).toBe(false);
    expect(expired(new Date(Date.now() - 1).toISOString())).toBe(true);
    expect(expired(undefined)).toBe(false);
  });
});
