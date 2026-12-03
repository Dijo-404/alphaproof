import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { verifyTypedData } from "viem";
import { generatePrivateKey } from "viem/accounts";
import {
  asset,
  check,
  expired,
  limits,
  mask,
  order,
  paid,
  pay,
  payer,
  refusal,
  requote,
  spent,
  tools,
  HspError,
  PERMIT2,
  TOOLS,
  type Limits,
  type Mcp,
  type Schema,
} from "../src/hsp.js";

const KEY = generatePrivateKey();
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: "object", properties, required });
const str: Schema = { type: "string" };

const SCHEMAS: Record<string, Schema> = {
  get_chain_config: obj({}),
  create_order: obj({ merchant_name: str, pay_to: str, cart_mandate: { type: "object" } }, ["merchant_name", "pay_to", "cart_mandate"]),
  get_order: obj({ flow_id: str }),
  prepare_payment: obj({ flow_id: str, payer: str, protocol: str }, ["flow_id", "payer", "protocol"]),
  finalize_payment: obj({ signature: str, payment_payload: {}, payment_mandate_contents: {}, cart_hash: str }, ["signature", "cart_hash"]),
  estimate_fee: obj({ flow_id: str }),
  submit_payment: obj({ payment_mandate_json: {} }, ["payment_mandate_json"]),
  query_payment: obj({ flow_id: str, payment_request_id: str, expected_merchant_name: str }, ["expected_merchant_name"]),
};

const TOKEN = "0x0000000000000000000000000000000000000abc";
const PAY_TO = "0x0000000000000000000000000000000000000002";
const CHAIN = { network: "hashkey-testnet", token: TOKEN };
const CONFIG = {
  networks: [{ chain_id: 97, name: "bsc-testnet" }, { chain_id: 133, name: "hashkey-testnet" }],
  tokens: [
    { chain_id: 97, address: PAY_TO, symbol: "USDC", payment_protocol: "eip3009" },
    { chain_id: 133, address: "0x0000000000000000000000000000000000000def", symbol: "USDT", payment_protocol: "permit2" },
    { chain_id: 133, address: TOKEN, symbol: "USDC", payment_protocol: "eip3009" },
  ],
};

const EIP712 = {
  domain: { name: "USDC", version: "2", chainId: 133, verifyingContract: TOKEN },
  types: {
    EIP712Domain: [
      { name: "name", type: "string" },
      { name: "version", type: "string" },
      { name: "chainId", type: "uint256" },
      { name: "verifyingContract", type: "address" },
    ],
    TransferWithAuthorization: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
      { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" },
      { name: "nonce", type: "bytes32" },
    ],
  },
  primaryType: "TransferWithAuthorization",
  message: {
    from: "0x0000000000000000000000000000000000000001",
    to: PAY_TO,
    value: "1000000",
    validAfter: "0",
    validBefore: "9999999999",
    nonce: `0x${"11".repeat(32)}`,
  },
};

const lim = (over: Partial<Limits> = {}): Limits => ({
  maxRaw: 1_000_000n,
  dayMax: 5_000_000n,
  allow: [PAY_TO],
  state: join(mkdtempSync(join(tmpdir(), "spend-")), "spend.json"),
  ...over,
});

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
    expect(() => check(obj({ cart: obj({ amount: obj({}) }) }), { cart: { amount: {}, extra: 1 } }, "o")).toThrow(/o.cart.extra: not in the live schema/);
    expect(() => check(SCHEMAS.create_order, { merchant_name: 1, pay_to: "0x", cart_mandate: {} }, "o")).toThrow(/wants string, got integer/);
  });
});

describe("seller", () => {
  it("builds a 1 USD x402 order for the chain 133 eip3009 token", async () => {
    const m = mock({
      get_chain_config: () => CONFIG,
      create_order: () => ({ flow_id: "f1", payment_request_id: "r1", payment_url: "https://pay" }),
    });
    const o = await order(await tools(m.client), "AlphaProof", PAY_TO, "abc");
    expect(o.flow_id).toBe("f1");
    const { merchant_name, pay_to, cart_mandate } = m.calls[1].args;
    expect([merchant_name, pay_to]).toEqual(["AlphaProof", PAY_TO]);
    const c = cart_mandate.contents;
    expect(c.id).toBe("ORDER-abc");
    expect(Date.parse(c.cart_expiry)).toBeGreaterThan(Date.now());
    expect(c.payment_request.method_data).toEqual([
      {
        supported_methods: "https://www.x402.org/",
        data: { x402Version: 2, network: "hashkey-testnet", chain_id: 133, contract_address: TOKEN, pay_to: PAY_TO, coin: "USDC" },
      },
    ]);
    expect(c.payment_request.details).toEqual({
      id: "PAY-abc",
      display_items: [{ label: "AlphaProof signal", amount: { currency: "USD", value: "1.00" } }],
      total: { label: "Total", amount: { currency: "USD", value: "1.00" } },
    });
  });

  it("refuses a chain config without the chain", () => {
    expect(() => asset(CONFIG, 177)).toThrow(/no network or token for chain 177/);
    expect(asset(CONFIG)).toMatchObject({ token: TOKEN, protocol: "eip3009" });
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
  const buy = (h: Record<string, (a: any) => unknown>) => mock({ get_chain_config: () => CONFIG, ...h });

  it("signs nothing without a typed yes", async () => {
    const m = buy({ prepare_payment: () => quote(), query_payment: () => ({}) });
    const sign = vi.spyOn(who, "sign");
    const t = io(["y"]);
    expect(await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, t.io, lim())).toEqual({ status: "stopped-before-sign" });
    expect(sign).not.toHaveBeenCalled();
    expect(m.names()).not.toContain("finalize_payment");
    expect(t.shown[0]).toMatchObject({ step: "prepare", pay_to: EIP712.message.to, payer: who.address, token_total_raw: "1000000" });
  });

  it("does not submit without a second yes", async () => {
    const m = buy({ prepare_payment: () => quote(), finalize_payment: () => ({ payment_mandate_json: "{}" }), query_payment: () => ({}) });
    expect((await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, io(["yes", "no"]).io, lim())).status).toBe("stopped-before-submit");
    expect(m.names()).not.toContain("submit_payment");
  });

  it("signs the eip712, requotes on 30043, submits once and polls to payment-safe", async () => {
    let finalizes = 0;
    let polls = 0;
    const m = buy({
      prepare_payment: () => quote(),
      finalize_payment: (a) => {
        if (++finalizes === 1) throw new Error("error 30043: quote expired");
        return { payment_mandate_json: JSON.stringify({ sig: a.signature }) };
      },
      submit_payment: () => ({ flow_id: "f1" }),
      query_payment: () => (polls++ === 0 ? {} : polls < 3 ? { status: "payment-submitted" } : { status: "payment-safe", attribution_verified: true, payment: { tx_signature: "0xtx" } }),
    });
    const r = await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, io(["yes", "yes", "yes"]).io, lim());
    expect(paid(r)).toBe(true);
    expect(m.names().filter((n) => n === "prepare_payment")).toHaveLength(2);
    expect(m.names().filter((n) => n === "submit_payment")).toHaveLength(1);
    expect(m.names()).not.toContain("create_order");
    const fin = m.calls.find((c) => c.name === "finalize_payment")!.args;
    expect(fin.cart_hash).toBe("0xcart");
    const { EIP712Domain: _, ...types } = EIP712.types;
    expect(await verifyTypedData({ address: who.address, domain: EIP712.domain, types, primaryType: "TransferWithAuthorization", message: EIP712.message as any, signature: fin.signature })).toBe(true);
  });

  it("requotes a quote that expires while waiting for yes instead of signing it", async () => {
    let n = 0;
    const m = buy({ prepare_payment: () => quote(++n === 1 ? Date.now() + 20 : Date.now() + 300_000), query_payment: () => ({}) });
    const t = io(["yes", "no"]);
    const ask = t.io.ask;
    t.io.ask = async () => (await new Promise((r) => setTimeout(r, 40)), ask());
    await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, t.io, lim());
    expect(m.names().filter((x) => x === "prepare_payment")).toHaveLength(2);
    expect(m.names()).not.toContain("finalize_payment");
  });

  it("only polls an order already submitted and stops on failure", async () => {
    let n = 0;
    const m = buy({ query_payment: () => ({ status: n++ === 0 ? "payment-processing" : "payment-failed" }) });
    expect((await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, io([]).io, lim())).status).toBe("payment-failed");
    expect(m.names()).toEqual(["query_payment", "query_payment"]);
  });

  it("shows a failed resume check before asking to sign", async () => {
    const m = buy({ prepare_payment: () => quote(), query_payment: () => { throw new Error("rate limited"); } });
    const t = io(["no"]);
    await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, t.io, lim());
    expect(t.shown[0]).toMatchObject({ step: "resume-check", error: "query_payment: rate limited" });
    expect(t.shown[1]).toMatchObject({ step: "prepare" });
  });

  it("gives up polling without a new order", async () => {
    const m = buy({ query_payment: () => ({ status: "payment-processing" }) });
    expect((await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, io([]).io, lim())).status).toBe("poll-timeout");
    expect(m.names().every((x) => x === "query_payment")).toBe(true);
  });
});

describe("spend guard", () => {
  const who = payer(KEY);
  const q = (over: object = {}) => ({ ...quote(), ...over });
  const e = (over: object = {}, message: object = {}) => ({ ...EIP712, ...over, message: { ...EIP712.message, ...message } });

  it("passes a matching eip3009 and permit2 quote", () => {
    expect(refusal(q(), EIP712, CHAIN, lim())).toBeUndefined();
    const permit = { domain: { name: "Permit2", chainId: 133, verifyingContract: PERMIT2 }, primaryType: "PermitTransferFrom", message: { permitted: { token: TOKEN, amount: "1000000" }, spender: PAY_TO } };
    expect(refusal(q({ pay_to: PAY_TO }), permit, { chain_id: 133, token: { address: TOKEN } }, lim())).toBeUndefined();
    expect(refusal(q({ pay_to: PAY_TO }), { ...permit, domain: { ...permit.domain, verifyingContract: TOKEN } }, CHAIN, lim())).toMatch(/not Permit2/);
    expect(refusal(q({ pay_to: PAY_TO }), { ...permit, message: { ...permit.message, permitted: { token: PAY_TO, amount: "1000000" } } }, CHAIN, lim())).toMatch(/permitted token/);
    expect(refusal(q({ pay_to: PAY_TO }), { ...permit, message: { ...permit.message, spender: "0x0000000000000000000000000000000000000003" } }, CHAIN, lim())).toMatch(/not in PAY_TO_ALLOW/);
  });

  it("refuses a total over MAX_PAY_RAW", () => {
    expect(refusal(q({ token_total_raw: "1000001" }), e({}, { value: "1000001" }), CHAIN, lim())).toMatch(/over MAX_PAY_RAW/);
    expect(refusal(q({ token_total_raw: undefined }), EIP712, CHAIN, lim())).toMatch(/no token_total_raw/);
  });

  it("refuses a pay_to outside PAY_TO_ALLOW", () => {
    expect(refusal(q(), e({}, { to: "0x0000000000000000000000000000000000000003" }), CHAIN, lim())).toMatch(/not in PAY_TO_ALLOW/);
    expect(refusal(q({ pay_to: "0x0000000000000000000000000000000000000003" }), EIP712, CHAIN, lim())).toMatch(/not in PAY_TO_ALLOW/);
  });

  it("refuses a chain id or verifyingContract that does not match get_chain_config", () => {
    expect(refusal(q(), e({ domain: { ...EIP712.domain, chainId: 177 } }), CHAIN, lim())).toMatch(/chainId 177 is not 133/);
    expect(refusal(q(), e({ domain: { ...EIP712.domain, verifyingContract: PAY_TO } }), CHAIN, lim())).toMatch(/is not the token/);
    expect(refusal(q(), EIP712, { network: "unknown", token: TOKEN }, lim())).toMatch(/no token or chain id/);
  });

  it("refuses a signed amount that differs from token_total_raw", () => {
    expect(refusal(q(), e({}, { value: "999999" }), CHAIN, lim())).toMatch(/signed amount 999999/);
  });

  it("refuses an expired quote and an unknown primaryType", () => {
    expect(refusal(q({ quote_expires_at: Date.now() - 1 }), EIP712, CHAIN, lim())).toBe("quote expired");
    expect(refusal(q({ quote_expires_at: String(Math.floor(Date.now() / 1000) - 1) }), EIP712, CHAIN, lim())).toBe("quote expired");
    expect(refusal(q({ quote_expires_at: undefined }), EIP712, CHAIN, lim())).toMatch(/missing or unreadable/);
    expect(refusal(q({ quote_expires_at: "soon" }), EIP712, CHAIN, lim())).toMatch(/missing or unreadable/);
    expect(refusal(q(), e({ primaryType: "Payment" }), CHAIN, lim())).toMatch(/primaryType Payment/);
  });

  it("refuses past MAX_PAY_RAW_PER_DAY across runs and resets on a new day", () => {
    const l = lim({ dayMax: 1_500_000n });
    writeFileSync(l.state, JSON.stringify({ day: new Date().toISOString().slice(0, 10), raw: "600000" }));
    expect(spent(l.state)).toBe(600_000n);
    expect(refusal(q(), EIP712, CHAIN, l)).toMatch(/MAX_PAY_RAW_PER_DAY/);
    writeFileSync(l.state, JSON.stringify({ day: "2000-01-01", raw: "600000" }));
    expect(refusal(q(), EIP712, CHAIN, l)).toBeUndefined();
  });

  it("signs nothing on a refusal and counts each signature toward the day", async () => {
    const l = lim({ dayMax: 1_500_000n });
    const sign = vi.spyOn(who, "sign");
    const run = (answers: string[]) => {
      const m = mock({ get_chain_config: () => CONFIG, prepare_payment: () => quote(), finalize_payment: () => ({ payment_mandate_json: "{}" }), query_payment: () => ({}) });
      return tools(m.client).then((call) => pay(call, { flow_id: "f1" }, "AlphaProof", who, io(answers).io, l));
    };
    expect((await run(["yes", "no"])).status).toBe("stopped-before-submit");
    expect(spent(l.state)).toBe(1_000_000n);
    expect(await run(["yes", "yes"])).toMatchObject({ status: "refused", reason: expect.stringMatching(/MAX_PAY_RAW_PER_DAY/) });
    expect(sign).toHaveBeenCalledTimes(1);
  });

  it("needs MAX_PAY_RAW, MAX_PAY_RAW_PER_DAY and PAY_TO_ALLOW", () => {
    const env = { MAX_PAY_RAW: "1000000", MAX_PAY_RAW_PER_DAY: "3000000", PAY_TO_ALLOW: ` ${PAY_TO}, 0x0000000000000000000000000000000000000003 ` };
    expect(limits(env, "/x")).toEqual({ maxRaw: 1_000_000n, dayMax: 3_000_000n, allow: [PAY_TO, "0x0000000000000000000000000000000000000003"], state: "/x" });
    expect(() => limits({ ...env, MAX_PAY_RAW: "" })).toThrow(/MAX_PAY_RAW/);
    expect(() => limits({ ...env, MAX_PAY_RAW_PER_DAY: "1.5" })).toThrow(/MAX_PAY_RAW_PER_DAY/);
    expect(() => limits({ ...env, PAY_TO_ALLOW: "" })).toThrow(/PAY_TO_ALLOW/);
    expect(() => limits({ ...env, PAY_TO_ALLOW: "0xnope" })).toThrow(/PAY_TO_ALLOW/);
  });

  it("shows only the first 10 chars of a signature", async () => {
    const sig = `0x${"ab".repeat(65)}`;
    expect(mask({ s: sig, j: JSON.stringify({ signature: sig }) })).toEqual({ s: "0xabababab", j: JSON.stringify({ signature: "0xabababab" }) });
    const m = mock({ get_chain_config: () => CONFIG, prepare_payment: () => quote(), finalize_payment: (a) => ({ payment_mandate_json: JSON.stringify({ sig: a.signature }) }), query_payment: () => ({}) });
    const t = io(["yes", "no"]);
    await pay(await tools(m.client), { flow_id: "f1" }, "AlphaProof", who, t.io, lim());
    const full = m.calls.find((c) => c.name === "finalize_payment")!.args.signature;
    expect(JSON.stringify(t.shown)).not.toContain(full);
    expect(JSON.stringify(t.shown)).toContain(full.slice(0, 10));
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
