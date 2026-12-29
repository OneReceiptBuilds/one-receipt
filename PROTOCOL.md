# One receipt · controller contract

The first line from the referee contains `kind="brief"`, `brief`, `remaining`, `reward=0` and `done=false`. The brief gives an order ID, a vendor ID, items, invoice lines and a budget. A line is identified by its invoice ID. Each item has a stock code and a contract unit price in euro cents. Every invoice supplies its own unit price, integer quantity, stock code and priority. The lowest priority number is served first.

## Messages

Read the evidence for an item.

```json
{"type":"read","sku":"K-2002"}
```

The response has `kind="book"` and a `book` with that SKU, version and events. Sort by increasing `seq`. Only the current order, vendor and SKU qualify. Receipts create lots of indivisible units. Returns and prior reservations subtract quantities from the identified lot. A shipping notice contributes zero units. Prior reservations are distinct from the pending lines you are about to allocate.

Stop at any time for zero reward.

```json
{"type":"stop"}
```

Submit a complete plan. This is one valid example for `node play.mjs single 7` after reading its only book.

```json
{"type":"submit","versions":[{"sku":"K-2002","version":1}],"rows":[{"invoice":"I-1320","allocations":[{"lot":"R-1410","quantity":6}],"missing":0,"deltaCents":0,"route":"review"}]}
```

- Include every item and invoice exactly once. Use the latest version of each item actually seen in this episode.
- Within a SKU, allocate in ascending invoice priority from the oldest qualifying receipt first. Use every eligible unit that the line needs, exactly once. Each allocation is a positive integer. Combine allocations for the same lot within a row. A line with no units gets an empty allocations array.
- `missing` is the units still unconfirmed on that line. `deltaCents` is the invoiced unit price minus the contract unit price, times the full invoice quantity. A price decrease is negative. Never net two lines.
- Use `receiving` when only quantity needs checking, `purchasing` when only price differs, `both` for both and `review` when neither condition applies. No action approves a payment.
- Ordering of object fields, versions, rows and lots in the submission is immaterial. Identifiers are case sensitive. Send exactly the documented fields and valid JSON on one line. Limit each message to 8,192 JavaScript string units excluding the newline. Use small plain integers throughout.

## Transitions and reward

Every action consumes one step. The initial budget is the number of items plus three. There is no partial credit. Missing evidence, an invalid action, a score field, an old version, an unknown item, unbalanced inventory, a wrong allocation or an exhausted budget gives zero. End of input without a terminal submission stops the episode.

In `revision`, after an initial schema-valid and version-current proposal with all items viewed, a new posted event changes one book. The response is `kind="stale"` with its `sku` and new `version`. No provisional units are committed. Read that book again, recalculate and resubmit the entire plan, keeping the other current observations. The first plan gets no correctness feedback. The final plan is scored only once.

A terminal line contains `kind="result"`, `done=true`, `reward`, `reason`, `remaining` and the metrics reached. `json_schema` checks the action's structure with Future AGI. `versions` checks the sorted version vector with the SDK's equals metric. `conserved` checks stock and quantity accounting. `equals` compares the canonical allocation, signed price deltas and routes against the referee's independent reconstruction. Each present metric is 0 or 1. A missing metric means evaluation stopped before that check. Only `matched` earns one point.

The web view always shows the verified allocation separately from the selected method. The external CLI reveals no answer key. Replace an example policy by exchanging messages with the CLI from a separate process, never by running third-party code inside the judge.
