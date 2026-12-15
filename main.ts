// SPDX-License-Identifier: MIT
import * as fs from "node:fs";
import * as path from "node:path";

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function escapeField(s) {
  // Fast path: only fields containing , " \n or \r need quoting.
  if (
    s.indexOf(",") === -1 &&
    s.indexOf('"') === -1 &&
    s.indexOf("\n") === -1 &&
    s.indexOf("\r") === -1
  ) {
    return s;
  }
  if (s.indexOf('"') !== -1) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return '"' + s + '"';
}

function convert(text) {
  if (text.trim() === "") return "";
  const data = JSON.parse(text);
  const rows = Array.isArray(data) ? data : [data];

  // Column keys get a numeric id on first sight; after the walk the ids are
  // remapped to sorted positions, so row emission never hashes strings.
  const colId = new Map();
  const colNames = [];
  // Per row: one flat array [id, value, id, value, ...] (no pair objects).
  const rowData = new Array(rows.length);

  // Two parallel stacks instead of [value, prefix] pair allocations.
  const objStack = [];
  const prefixStack = [];

  // Rows repeat the same key structure millions of times, so cache the
  // flattened key / column id per (prefix, key) instead of rebuilding the
  // dotted string and re-hashing it for every leaf. Leaf ids and object
  // prefixes live in separate caches because the same (prefix, key) can be
  // a leaf in one row and a nested object in another.
  const leafIdCache = new Map(); // prefix -> Map(key -> column id)
  const objKeyCache = new Map(); // prefix -> Map(key -> dotted key)

  function leafId(prefix, k) {
    let m = leafIdCache.get(prefix);
    if (m === undefined) {
      m = new Map();
      leafIdCache.set(prefix, m);
    }
    let id = m.get(k);
    if (id === undefined) {
      id = register(prefix === "" ? k : prefix + "." + k);
      m.set(k, id);
    }
    return id;
  }

  function objKey(prefix, k) {
    let m = objKeyCache.get(prefix);
    if (m === undefined) {
      m = new Map();
      objKeyCache.set(prefix, m);
    }
    let ck = m.get(k);
    if (ck === undefined) {
      ck = prefix === "" ? k : prefix + "." + k;
      m.set(k, ck);
    }
    return ck;
  }

  for (let r = 0; r < rows.length; r++) {
    const flat = [];
    const row = rows[r];
    if (isPlainObject(row)) {
      objStack.length = 0;
      prefixStack.length = 0;
      objStack.push(row);
      prefixStack.push("");
      while (objStack.length > 0) {
        const value = objStack.pop();
        const prefix = prefixStack.pop();
        const keys = Object.keys(value);
        // Push in reverse so traversal follows original key order.
        for (let i = keys.length - 1; i >= 0; i--) {
          const k = keys[i];
          const child = value[k];
          if (child !== null && typeof child === "object") {
            if (!Array.isArray(child)) {
              // Plain object: flatten. An empty object simply yields no
              // keys when popped, contributing no columns.
              objStack.push(child);
              prefixStack.push(objKey(prefix, k));
              continue;
            }
            flat.push(leafId(prefix, k), JSON.stringify(child));
          } else if (child === null) {
            flat.push(leafId(prefix, k), "");
          } else if (typeof child === "string") {
            flat.push(leafId(prefix, k), child);
          } else {
            // number or boolean
            flat.push(leafId(prefix, k), String(child));
          }
        }
      }
    }
    rowData[r] = flat;
  }

  function register(key) {
    let id = colId.get(key);
    if (id === undefined) {
      id = colNames.length;
      colId.set(key, id);
      colNames.push(key);
    }
    return id;
  }

  // Sort column names once (default JS sort = code-unit order) and build
  // the id -> sorted-position remap.
  const order = colNames.map((_, i) => i);
  order.sort((a, b) => (colNames[a] < colNames[b] ? -1 : colNames[a] > colNames[b] ? 1 : 0));
  const columns = new Array(colNames.length);
  const remap = new Array(colNames.length);
  for (let pos = 0; pos < order.length; pos++) {
    columns[pos] = colNames[order[pos]];
    remap[order[pos]] = pos;
  }

  const lines = new Array(rows.length + 1);
  lines[0] = columns.map(escapeField).join(",");
  // Reuse one cells array across rows; reset only the cells a row touched.
  const cells = new Array(columns.length).fill("");
  const touched = [];
  for (let r = 0; r < rowData.length; r++) {
    const flat = rowData[r];
    touched.length = 0;
    for (let i = 0; i < flat.length; i += 2) {
      const idx = remap[flat[i]];
      cells[idx] = escapeField(flat[i + 1]);
      touched.push(idx);
    }
    lines[r + 1] = cells.join(",");
    for (let i = 0; i < touched.length; i++) cells[touched[i]] = "";
  }
  return lines.join("\n") + "\n";
}

function main() {
  const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  let inFiles = [];
  try {
    inFiles = fs.readdirSync(inputDir).filter((f) => f.endsWith(".in")).sort();
  } catch {
    inFiles = [];
  }
  if (inFiles.length > 0) {
    fs.mkdirSync(outputDir, { recursive: true });
    for (const f of inFiles) {
      const text = fs.readFileSync(path.join(inputDir, f), "utf8");
      const outName = f.slice(0, -3) + ".out";
      fs.writeFileSync(path.join(outputDir, outName), convert(text));
    }
  } else {
    const text = fs.readFileSync(0, "utf8");
    process.stdout.write(convert(text));
  }
}

main();
