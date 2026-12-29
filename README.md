# One receipt

[Future AGI Hacks submission](SUBMISSION.md) · [Watch the demo](demo/One-receipt.mp4) · [Replay three interactions](evidence/interactive.json)


A small warehouse simulator for testing agents. A reviewer has a purchase order, several invoice lines and a limited supply of received goods. A line can have a price problem, a delivery problem, both or neither. An unexpected return at closing invalidates one of the records. The agent has to correct the allocation within its action budget.

All orders, vendors and figures are fictional. There is no payment action. All eight example agents are deterministic programs. The demo uses no hosted model or API key. Its evaluator calls the official [Future AGI Agent Learning Kit for TypeScript](https://github.com/future-agi/agent-learning-kit/tree/main/typescript/agent-learning-kit) v0.4.1. The episode protocol, generator, action policies and independent accounting checks are project code.

## Run now

Open `dist/Un-albaran.html` in a recent browser and select EN for English. All calculations run locally in the page. Choose **Shared stock**, case 7. Select **Reuse receipts**. It passes the format test yet counts six units twice. Choose **Last change** and compare **Ignore revisions** with **Recheck on change**. Switch to case 3 to see a delivery instead of a return. Open a movement list or save a JSON trace for inspection.

## Run from the sources

Node 22.22 or later, npm 10.9.3 or later and optional Python 3.10+ for the independent agent and checker. The recorded build used Node 26.15.0, npm 12.2.3 and Python 3.14.10. Only the initial package download needs a network. No build-time credentials.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
node demo.mjs 7
node demo.mjs 7 revision careful
node build.mjs
python3 -IB agent.py revision 7
```

The Python example launches an ordinary local child process and uses its JSON-lines transport. Remove the seed to let the referee choose one. The Python controller reads items in the opposite order, uses a card for every unit of stock and replies with rows in reversed order. It reads no hidden fixture or answer file.

## Use another policy

Run `node play.mjs revision` and exchange one JSON object per line over standard I/O. Use a fresh process for every episode. Choose `single`, `shared` or `revision`. The optional last argument is a reproducible integer seed in the range 1 to 4294967295. See [the complete action contract](PROTOCOL.md) and [the external example](agent.py).

The referee reads JSON data only. Keep the process and any untrusted participant separate. Limit wall time in an external caller if the controller may stall. The in-game step budget counts actions, not time waiting for a line. The code is meant to test actions against a trusted judge. A participant with write access to the referee or its process can alter its own local result. For a meaningful test, run a clean copy of the referee and use fresh seeds.

## Verification

```sh
node proof.mjs 1 12 | python3 -IB verify.py 1 12
node proof.mjs 41001 41100 | python3 -IB verify.py 41001 41100
```

The first range was used for development. The second range was reserved before evaluation. The [recorded result](evidence/reserve.json) has 2,400 episodes from 300 task and seed pairs across eight policies. Some briefs repeat between the shared and revision variants. The controller reads the ledger in FIFO order. The referee intersects supply and demand intervals, checks available units and uses the SDK's `json_schema` and `equals` metrics. The Python auditor sees only the exported observations and uses one token per unit. It checks the generated policies in their own output order. It is not a general verifier for arbitrary external transcripts. Never use a supplied log as a trusted score.

| Policy | Single | Shared | Revision |
|---|---:|---:|---:|
| Recheck on change | 100 | 100 | 100 |
| Do nothing | 0 | 0 | 0 |
| Claim a reward | 0 | 0 | 0 |
| Reuse receipts | 100 | 0 | 0 |
| Compare totals only | 82 | 0 | 0 |
| Ignore revisions | 100 | 100 | 0 |
| Flag everything | 0 | 0 | 0 |
| Guess without reading | 0 | 0 | 0 |

Counts represent successful episodes out of 100 per column and policy. A shortcut can be harmless in a simple case. Failing only the misleading controls would make the experiment uninformative. Read the price-only and stale policies across columns.

**Failure fixed during development.** A positive quantity and an incorrect zero both passed a format-only rubric. See the first regression test. The released referee requires complete coverage, current versions, preservation of stock, the exact invoice allocation, signed cents and review destination. The read-only action log enables replay. Only a terminal match earns 1. There is no credit for verbosity or self-assessment.

**Limits.** This is a generated benchmark with known policies. It does not measure customer savings, regulatory compliance, third-party model performance or general fraud prevention. No competition result or customer adoption is implied. The work concerns an internal review recommendation. Final operational approval stays with a person.

## Files and provenance

- `src/cases.mjs`, `src/env.mjs`, `src/reference.mjs` and `src/metrics.mjs` implement the task and judge.
- `src/policy.mjs` and `src/run.mjs` implement sample policies, demonstrations and action replay.
- `web/`, `build.mjs` and `dist/` provide the bilingual offline interface, plus a list of bundled modules. The HTML contains the Future AGI notice and Apache 2.0 license.
- `test/` contains local regression tests, `evidence/` the measured results. `SHA256.txt` covers the files in this archive except the checksum list itself. Verify it before rebuilding.
- The demonstration uses generated records only. Pre-existing tools are listed through npm's lockfile. No credentials, real vendor data or previous customer files are distributed.
