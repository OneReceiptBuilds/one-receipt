# One Receipt • Future AGI Hacks

**Problem 01 · Real business problems**  
**Track 05 · Best RL environment**

One delivery can appear to justify two invoices. A receiving clerk must decide which quantities are still unsupported and send each issue to the right team. Checking the total in euros hides offsetting price errors. Matching each invoice to the same receipt independently silently spends stock twice.

## What to try

Start [the two-minute demo](demo/One-receipt.mp4) or download [the browser lab](dist/Un-albaran.html) and open it locally. Select EN for English. The video is silent with English and Spanish subtitle tracks. The separate [English](demo/One-receipt.en.srt) and [Spanish](demo/One-receipt.es.srt) captions work in players that do not show embedded tracks.

Select case 7, Shared stock, then Reuse receipts. Seven units are available. The first invoice takes six and the next asks for seven. Only one remains for that second invoice. Switch to Last change to watch a return change its shortfall from six to seven. Case 3 goes the other way. The returned observation invalidates earlier evidence.

For a fresh challenge run `node play.mjs revision` after the setup in [README](README.md). A new case starts without an answer key. Replace any policy with a controller that exchanges [actions and observations](PROTOCOL.md) through standard streams. There is one public interface for all three levels.

## What keeps the agent grounded?

A response has to cite current observations for the exact order, vendor and item. Each receipt has a finite balance. The controller reads the records, applies reservations and returns, proposes an allocation and revisits a changed item before resubmitting. The referee checks structure, versions and conservation of units, then reconstructs an exact allocation from a separate calculation. A well-formed answer with a single cent wrong scores zero. The only possible outcome of a successful run is a recommendation for human review.

## How to verify

- Run `node review.mjs` to replay the [three interactive traces](evidence/interactive.json) through the command-line interface. Each is paired with an idle controller, an invented reward and a one-cent error in the recorded allocation.
- The traces were produced by an AI coding assistant during development using fresh random cases and the interactive protocol. The assistant had inspected the implementation. These are integration checks. They do not measure performance on a blind external evaluation.
- The [separate study](evidence/reserve.json) contains aggregate results for eight fixed policies and 300 scenarios. The independent Python auditor uses a unit-level inventory model. All data are synthetic. Results are specific to this environment.
- Node.js, TypeScript SDK through JavaScript modules, optional Python, vanilla browser UI. The official Future AGI Agent Learning Kit 0.4.1 runs `json_schema` and `equals` locally. The step log and the reader are project code.

## Tracing and evaluation evidence

The [complete run](evidence/trace.png) covers revision case 7. A return invalidates the first proposal. The agent rereads the changed record within its five-action budget. The shortage increases from six to seven units.

The [pricing correction](evidence/price.png) came from tracing single case 6. The controller described as comparing totals actually reported zero without examining prices. We relabelled the baseline to preserve its measurements and added a quantity-weighted totals check. It now reports the €1.62 difference in that example. The exact match score changed from 0 to 1 without altering the referee.

The [evaluation](evidence/scores.png) shows what still goes wrong. The totals agreed in all 24 more complex development cases, yet that policy failed all 24 line reviews. The careful policy passed all 24. We recommend reviewing each invoice even when the totals agree.

We used Future AGI's FITracer and Agent Learning Kit locally. The screenshots are from our reader for [the in-memory export](evidence/traceai.json). Open `dist/TraceAI.html` for the raw actions and scoring data or run `node trace.mjs` for a fresh export. Inspect the final 31.5 seconds of the video for the three evidence screens.

## Provenance and limitations

This entry was developed with AI assistance. The project record places earlier separate purchase-matching experiments on 26 and 27 December 2026 and this environment, judge, UI and demonstration on 29 December 2026. No entrant-authored project component from before 15 December was identified in the reviewed materials. Established dependencies and their versions are listed in the [lockfile](package-lock.json). The bundled SDK's [license](third-party/agent-learning-kit/LICENSE) and [notice](third-party/agent-learning-kit/NOTICE) are included.

The accounting problem is based on a general business workflow. There are no customer records, financial transfers or external model calls in the example policies. Actual decisions, fees and operational savings have not been tested with a company. Serve the referee from a trusted copy under your control when evaluating an outside agent.
