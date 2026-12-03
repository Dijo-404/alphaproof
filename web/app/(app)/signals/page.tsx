import Link from "next/link";
import { EXPLORER, NETWORK, VAULT } from "@/lib/chain";
import { feed, REASONS } from "@/lib/feed";
import { Stamp, Tag } from "@/components/tag";

export const revalidate = 30;

const SELLER = process.env.NEXT_PUBLIC_SIGNAL_URL?.replace(/\/+$/, "");
const NEWS = 4;

const flow: [string, string][] = [
  ["buyer asks the seller for an order of 1 USD", "POST /signal/order"],
  ["seller opens an HSP order, gets flow_id and a payment request", "create_order"],
  ["buyer takes a 5-minute quote and signs the EIP-712 mandate", "prepare_payment"],
  ["buyer finalizes and submits the payment", "submit_payment"],
  ["seller waits for payment-safe and a verified merchant", "query_payment"],
  ["seller returns the current committed call id and its commit tx", "GET /signal/:flow_id"],
  ["buyer checks that id on /verify", "/verify"],
];

const safety: [string, string, boolean][] = [
  ["Vault rules: trade cap, hard cap, cooldown, slippage, TWAP and ref checks", "ON-CHAIN vault", true],
  ["Only the owner can withdraw or pause", "ON-CHAIN vault", true],
  ["A trade needs a fresh committed UP prediction", "ON-CHAIN vault / PredictionLog", true],
  ["Every transaction is simulated before it is sent", "KEEPER", true],
  ["Kill switch stops all sends", "KEEPER", true],
  ["Daily transaction and gas budgets", "KEEPER", true],
  ["Hash-chained audit log of every keeper send", "KEEPER", true],
  ["Spend cap, recipient allowlist, yes asked before sign and before submit", "HSP BUYER", NETWORK === "TESTNET"],
  ["Rate limit on orders", "SELLER", NETWORK === "TESTNET"],
  ["Scraped news is sanitized and can only make the keeper hold back", "NEWS GATE", true],
];

export default async function Signals() {
  const f = await feed();
  const last = f.calls.at(-1);
  const news = f.abstains.filter((a) => a.reason === NEWS).length;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Paid signals</h1>
        {f.board && <Stamp block={f.block} />}
      </div>
      <p className="lede narrow">
        Another agent pays over HSP, the HashKey Settlement Platform, and gets the id of the call AlphaProof has already committed on chain. The call is on chain before the buyer
        receives it and before its outcome is known, so the buyer can check it on <Link href="/verify">/verify</Link> instead of trusting us.
      </p>

      <section className="runlog" aria-label="Paid signal flow">
        <i className="runlog-rule" aria-hidden="true" />
        <div className="runlog-head">
          <span>Paid signal flow</span>
          <Tag label={NETWORK === "TESTNET" ? "LIVE" : "NOT LIVE YET"} />
        </div>
        <ol>
          {flow.map(([label, tool]) => (
            <li key={tool}>
              <span aria-hidden="true">›</span> {label}
              <b>{tool}</b>
            </li>
          ))}
        </ol>
      </section>
      <p className="caption">
        First paid order on 3 Dec: 1.0004 USDC on Base Sepolia (
        <a href="https://sepolia.basescan.org/tx/0xd2303bb2eff59a9bace86ad833e5f232593a0bd3b097d7500ef7dee74ed10eee" target="_blank" rel="noreferrer">
          payment tx
        </a>
        ). HSP marked it <code>payment-safe</code> with a verified merchant, and the receipt returned call 124 (
        <a href="https://testnet-explorer.hskchain.net/tx/0xfa8d3ec8c4cfaba3763e74254a0692c4ce74e13ee3b721fa0eec91056dcf2ff2" target="_blank" rel="noreferrer">
          commit tx
        </a>
        ).
      </p>

      <div className="split">
        <section className="panel">
          <div className="panel-head">
            <h2>Current committed call</h2>
            <Tag label={last ? "LIVE" : "NOT LIVE YET"} />
          </div>
          {last ? (
            <dl className="rows">
              <div>
                <dt>Call id</dt>
                <dd className="num">#{last.id}</dd>
              </div>
              <div>
                <dt>Direction</dt>
                <dd>{last.dir === 0 ? "UP" : "DOWN"}</dd>
              </div>
              <div>
                <dt>Probability</dt>
                <dd className="num">{last.pBps} bps</dd>
              </div>
              <div>
                <dt>Commit tx</dt>
                <dd>
                  <a href={`${EXPLORER}/tx/${last.tx}`} target="_blank" rel="noreferrer">
                    Explorer
                  </a>
                </dd>
              </div>
            </dl>
          ) : (
            <p className="empty">{f.error ? `The chain did not answer (${f.error}).` : "No call committed yet."}</p>
          )}
          <Link href="/verify?auto=1" className="quiet-link">
            Check it on /verify
          </Link>
        </section>

        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Seller endpoint</h2>
              <Tag label={SELLER ? "LIVE" : "NOT LIVE YET"} />
            </div>
            {SELLER ? (
              <dl className="rows">
                <div>
                  <dt>Order</dt>
                  <dd>
                    <code>POST {SELLER}/signal/order</code>
                  </dd>
                </div>
                <div>
                  <dt>Receipt</dt>
                  <dd>
                    <code>GET {SELLER}/signal/:flow_id</code>
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="empty">The seller runs on the VM, whose IP HSP allowlisted, and is not public yet. Buyers run <code>pay.mjs</code> on that host.</p>
            )}
            <p className="caption">
              Pay from a terminal with <code>node scripts/pay.mjs</code>. It asks for a typed yes before it signs and before it submits.
            </p>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>News gate</h2>
              <Tag label={f.board ? "LIVE" : "NOT LIVE YET"} />
            </div>
            {f.board ? (
              <ul className="bars">
                <li>
                  <span>Abstained: {REASONS[NEWS]}</span>
                  <span className="num">{news}</span>
                  <i style={{ transform: `scaleX(${f.abstains.length ? news / f.abstains.length : 0})` }} />
                </li>
                <li>
                  <span>All abstentions</span>
                  <span className="num">{f.abstains.length}</span>
                  <i />
                </li>
              </ul>
            ) : (
              <p className="empty">{f.error ? "The chain did not answer." : "PredictionLog is not deployed yet."}</p>
            )}
            <p className="caption">
              Firecrawl finds fresh HashKey news and Laya, an open decision model, judges it. Its probabilities are UNCALIBRATED. On a risk event the keeper abstains with
              reason 4 and a featuresHash of the gate file, so the skip is on the public record.
            </p>
          </section>
        </div>
      </div>

      <section className="panel" id="safety">
        <div className="panel-head">
          <h2>Safety layers</h2>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Layer</th>
                <th>Enforced by</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {safety.map(([layer, where, chain]) => (
                <tr key={layer}>
                  <td>{layer}</td>
                  <td>{where}</td>
                  <td>
                    <Tag label={chain && VAULT ? "LIVE" : "NOT LIVE YET"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="caption">On-chain rules hold even if the keeper key leaks. The keeper and news layers run on HSK testnet sends and the HSP buyer on a Base Sepolia payment. The seller and its order rate limit run on our VM, but the seller is not public yet.</p>
      </section>
    </div>
  );
}
