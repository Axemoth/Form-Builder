import assert from "node:assert/strict";
import test from "node:test";
import { csvCell } from "../packages/trpc/server/utils/csv.ts";

test("CSV cells escape quotes and preserve ordinary values", () => {
  assert.equal(csvCell('Hello, "world"'), '"Hello, ""world"""');
  assert.equal(csvCell("42"), '"42"');
});

test("CSV cells neutralize spreadsheet formulas, including after whitespace", () => {
  for (const value of ["=1+1", "+cmd", "-1+2", "@SUM(A1)", " \t=1+1"]) {
    assert.equal(csvCell(value), `"'${value}"`);
  }
});
