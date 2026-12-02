import { createPublicClient, http, type Address } from "viem";
import { EXPLORER, hsk, KEEPER, LIVE, LOG, logAbi, POOL, REPO_URL, UPSTREAM, V0_HASH, V1_HASH, VAULT } from "@/lib/chain";
import { UA } from "@/lib/proxy";

export const revalidate = 30;

const client = createPublicClient({ chain: hsk, transport: http(UPSTREAM, { fetchOptions: { headers: { "user-agent": UA } } }) });

type Board = readonly [bigint, bigint, bigint, bigint, bigint, bigint];

async function scoreboard(): Promise<Board | null> {
  if (!LOG) return null;
  try {
    return (await client.readContract({ address: LOG, abi: logAbi, functionName: "scoreboard" })) as Board;
  } catch {
    return null;
  }
}

function Tag({ label }: { label: "LIVE" | "BASELINE" | "BACKTEST" | "NOT LIVE YET" }) {
  return <span className={`tag ${label.replace(/ /g, "-").toLowerCase()}`}>{label === "LIVE" ? LIVE : label}</span>;
}

function Link({ name, address }: { name: string; address?: Address }) {
  return (
    <li>
      <span>{name}</span>
      {address ? (
        <span>
          <Tag label="LIVE" />{" "}
          <a href={`${EXPLORER}/address/${address}`} target="_blank" rel="noreferrer">
            <code>{address}</code>
          </a>
        </span>
      ) : (
        <Tag label="NOT LIVE YET" />
      )}
    </li>
  );
}

function Score({ board }: { board: Board }) {
  const [committed, resolved, voided, abstained, hits, brier] = board;
  const n = Number(resolved);
  const rows: [string, string][] = [
    ["Committed", committed.toString()],
    ["Abstained", abstained.toString()],
    ["Resolved", resolved.toString()],
    ["Void", voided.toString()],
    ["Hits", hits.toString()],
    ["Hit rate", n ? `${((Number(hits) / n) * 100).toFixed(1)}%` : "no resolved calls yet"],
    ["Mean Brier", n ? (Number(brier) / 1e8 / n).toFixed(4) : "no resolved calls yet"],
  ];
  return (
    <>
      <dl className="grid">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="note">Read from scoreboard() on chain {hsk.id}. Small sample, not evidence of skill.</p>
    </>
  );
}

export default async function Home() {
  const board = await scoreboard();
  return (
    <main>
      <section className="hero">
        <h1>AlphaProof</h1>
        <p>An AI trading agent on HSKSwap whose every call, and every abstention, is committed on HSK Chain before the market answers.</p>
      </section>

      <section>
        <h2>
          Scoreboard <Tag label={board ? "LIVE" : "NOT LIVE YET"} />
        </h2>
        {board ? (
          <Score board={board} />
        ) : (
          <p className="note">{LOG ? "Could not read scoreboard() right now. Try again shortly." : "PredictionLog is not deployed yet."}</p>
        )}
      </section>

      <section>
        <h2>
          How it works <Tag label={LOG ? "LIVE" : "NOT LIVE YET"} />
        </h2>
        <ol className="steps">
          <li>
            <b>Commit.</b> Every 10 minutes the keeper commits its direction and probability in the clear, plus a hash of its model, features and a secret nonce, or an abstention, to PredictionLog before the outcome is known.
          </li>
          <li>
            <b>Resolve.</b> After the horizon anyone can call resolve(). The contract scores the call from the pool&apos;s own 10-minute TWAP, with a strict tick threshold.
          </li>
          <li>
            <b>Reveal.</b> The keeper reveals the model hash, features hash and nonce behind each commit. The contract checks them against the commit, so anyone can see which model made it.
          </li>
          <li>
            <b>Trade.</b> {!VAULT && <Tag label="NOT LIVE YET" />} Trades go only through AgentVault, which checks a fresh UP call and hard limits on chain. The agent cannot withdraw funds.
          </li>
        </ol>
      </section>

      <section>
        <h2>Models</h2>
        <ul className="models">
          <li>
            <span>
              v0 rule <Tag label="BASELINE" />
            </span>
            <code>{V0_HASH ?? "hash not published yet"}</code>
          </li>
          <li>
            <span>
              v1 logistic <Tag label={V1_HASH ? "BACKTEST" : "NOT LIVE YET"} />
            </span>
            <code>{V1_HASH ?? "hash not published yet"}</code>
          </li>
        </ul>
      </section>

      <section>
        <h2>Contracts</h2>
        <ul className="links">
          <Link name="PredictionLog" address={LOG} />
          <Link name="AgentVault" address={VAULT} />
          <Link name="Keeper" address={KEEPER} />
          <Link name="WHSK/USDT pool" address={POOL} />
        </ul>
      </section>

      <footer>
        <a href="/verify">Verify the record yourself</a>
        <a href="/agent">Ask the agent</a>
        {REPO_URL && (
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            Source
          </a>
        )}
      </footer>
    </main>
  );
}
