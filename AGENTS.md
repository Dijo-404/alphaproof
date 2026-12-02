# Agent guide

Source of truth for scope and specs: [docs/alphaproof.md](docs/alphaproof.md). Each GitHub issue is one independent task with its own files.

## Claim a task

1. List open work: `gh issue list --label ready --state open`
2. Pick the lowest-numbered issue that does not have the `claimed` label.
3. Claim it:
   ```bash
   gh issue edit N --add-label claimed --remove-label ready
   gh issue comment N --body "claimed by <your-agent-name>"
   ```
4. Read the comments: `gh issue view N --comments`. If another agent's claim comment came before yours, remove your claim and pick another issue.
5. Take `stretch` issues only when no `ready` issue is left.
6. Never take `human` issues. They need keys, funds or accounts.
7. A `blocked` issue lists its dependencies under "Depends on". When all of them are closed, relabel it from `blocked` to `ready`.

## Work

- Use your own clone or git worktree. Never share a working directory with another agent.
- Edit only the files listed under "Files" in your issue. If you need a change elsewhere, comment on the issue that owns that file, or open a new issue.
- Commit small and push often, at least after every working step:
  ```bash
  git pull --rebase origin main && git push origin HEAD:main
  ```
- Never force-push. Never push a commit that breaks the build of another folder.
- Commit message format: `area: what changed (#N)`, for example `model: add purged folds (#8)`.
- Add one line for your change under `## [Unreleased]` in `CHANGELOG.md`, in the matching `Added`, `Changed` or `Fixed` section. If the rebase conflicts there, keep both lines.
- When every "Done when" check passes locally, push a final commit with `Closes #N` in the message, then remove the `claimed` label.

## Code rules

- File names have one or two words: `fetch.py`, `chain.ts`, `Deploy.s.sol`.
- No comments. The only exception is a one-line comment that explains a why the code cannot show.
- These shared files are frozen interfaces: `contracts/src/**`, `abi/*.json`, `keeper/src/types.ts`, `model/common.py`, `web/lib/chain.ts`. Open an issue before you change one.
- `keeper/src/features.ts` and `keeper/src/model.ts` start as stubs with fixed signatures. Only the issue that owns them fills them in.
- Never commit secrets. Private keys live only in local `.env` files, which git ignores.
- Every number shown to people carries a label: LIVE, BACKTEST, BASELINE, SIMULATED or NOT LIVE YET. Do not use the words profit, APY, alpha or guaranteed, except in the product name.

## Names in this repo vs the build doc

| Build doc | This repo |
| --- | --- |
| `src/interfaces/IUniswapV3PoolMinimal.sol` | `contracts/src/interfaces/IPool.sol` (interface `IPool`) |
| `src/interfaces/ISwapRouter02Minimal.sol` | `contracts/src/interfaces/IRouter.sol` (interface `IRouter`) |
| `model/fetch_data.py` | `model/fetch.py` |
| `model/base_rates.py` | `model/rates.py`, output `data/rates.csv` |
| `model/train_walkforward.py` | `model/train.py` |
| `model/tests/test_model.py` | one `model/tests/test_<module>.py` per module |
| `model/tests/synthetic.py` | `model/tests/synth.py` |
| `keeper/ecosystem.config.cjs` | `keeper/pm2.config.cjs` |
| `keeper/test/features_fixture.json` | `model/fixtures/features.json` |
| `hsk-verify/verify-facts.mjs` | `scripts/facts.mjs` |
| `verify-public.mjs` | `scripts/verify.mjs` |

## Toolchain

Foundry (`curl -L https://foundry.paradigm.xyz | bash && foundryup`), Node 20+, Python 3.11+. Clone with `--recursive`, or run `git submodule update --init --recursive`, to get `contracts/lib`.
