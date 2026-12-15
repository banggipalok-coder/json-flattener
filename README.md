# Fastest Nested JSON Flattener to Dotted CSV

[![make.fun · u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/banggipalok-coder/json-flattener/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/banggipalok-coder/json-flattener/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

Reads a JSON array of objects and writes a deterministic CSV table: nested
plain objects are flattened into dotted keys (`a.b.c`), arrays stay as compact
JSON strings, and `null`/missing fields become empty strings. Column names
are sorted lexicographically for the header row, input row order is
preserved, and fields containing commas, quotes, or newlines are quoted per
RFC 4180 (internal quotes doubled). Header names are quoted when needed.

## Usage

- File mode: every `<id>.in` in `MAKEFUN_INPUT_DIR` (default `/input`) is
  converted to `<id>.out` in `MAKEFUN_OUTPUT_DIR` (default `/output`).
- Stdin mode: with no `.in` files present, JSON is read from stdin and CSV
  is written to stdout.

```sh
echo '[{"id":1,"user":{"name":"Ada","age":30}},{"id":2,"user":{"name":"Bob, Jr."},"active":true}]' | node main.ts
# active,id,user.age,user.name
# ,1,30,Ada
# true,2,,"Bob, Jr."
```

## Algorithm

Least CPU time wins, so the converter is built around one `JSON.parse` and a
single pass over the data:

1. **One parse** of the full input text.
2. **Single iterative walk per row** using two parallel stacks (objects and
   their dotted prefixes) — no recursion, no intermediate row objects, no
   per-node pair allocations. Each leaf is stored in one flat per-row array
   as `[columnId, value, ...]`.
3. **Column ids, not strings, during the walk.** A key gets a numeric id on
   first sight; a per-`(prefix, key)` cache means the dotted key string is
   built once per distinct path instead of once per leaf.
4. **Sort once, remap once.** Column names are sorted a single time and the
   ids are remapped to sorted positions, so row emission is pure array
   indexing.
5. **Cheap emission.** One cells array is reused across rows (only touched
   cells are reset), fields are escaped only when they contain `,`, `"`,
   `\n`, or `\r` (fast `indexOf` checks, no regex on the hot path), and all
   output lines are joined in a single `join`.

## Benchmarks

Local end-to-end timings (Node, 5 runs, median), 50,000 rows with nesting
depth 4 and 34 flattened columns (32.7 MB input, 9.2 MB output):

| Version | Median | Min |
| --- | ---: | ---: |
| Naive baseline (recursive flatten into objects + per-row header scan) | 1,504 ms | 1,473 ms |
| This solver, first version | 1,801 ms | 1,590 ms |
| This solver, final | 1,272 ms | 1,220 ms |

Of the final runtime, roughly 450 ms is file read plus `JSON.parse` alone.
Correctness was verified against an independent Python reference
implementation on 700 randomized cases (nesting depth up to 5, arrays,
nulls, commas/quotes/newlines in strings and keys, unicode, empty objects,
missing keys, floats and exponents) with 0 mismatches, plus the official
sample in both stdin and file mode.

## License

MIT — see [LICENSE](LICENSE).
