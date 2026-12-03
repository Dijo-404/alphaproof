# AI usage

## No LLM in the decision path

No large language model decides, sizes or sends anything.

| Part | What decides | LLM |
| --- | --- | --- |
| Predictions (v0 BASELINE) | A fixed rule on the CEX to pool price gap, published with its hash | No |
| Predictions (v1, only if both directions pass the switch rule) | Logistic regression trained with scikit-learn; the exact file is hashed and committed on chain | No |
| Abstains | The same rule or model, plus data checks | No |
| Trades | `AgentVault` gates on chain; the keeper can only ask | No |
| Scores | `PredictionLog` from the pool TWAP; `/verify` recomputes them in the browser | No |
| `/agent` risk chat | Fixed intents matched by rules. Refusals are real contract reverts read by simulation. Parameter changes are tighten-only (`set cap`, `set cooldown`, `set min p` and the rest) plus `pause`; each is checked against the current params, simulated as `setParams` or `pause`, and sent only after the owner signs in the wallet | No |

The `/agent` risk chat has no LLM: it matches fixed intents and never signs. Only the owner's wallet signs a change, and a looser value or `unpause` is refused. An LLM chat is on the [roadmap](ROADMAP.md) as NOT LIVE YET. If it ships, it explains state only and never sends a transaction.

## AI assistants used to build it

| Tool | Used for |
| --- | --- |
| Claude (Anthropic), including Claude Code | Drafting docs, writing code and tests, reviewing diffs |

AI agents wrote and pushed most of the code and docs straight to `main`, with no pull request step. The team reviews that work after it lands. Contract, model, keeper and web tests, plus the on-chain `/verify` check, are the gate, not the assistant's word. Team members add any other tool they used to this table.
