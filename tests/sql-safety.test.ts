import { describe, expect, it } from "vitest";
import { enforceLimit, validateReadOnlySql } from "../src/lib/sql-safety.js";

describe("sql safety", () => {
  it("allows basic select", () => {
    const result = validateReadOnlySql("SELECT id, email FROM users");
    expect(result.ok).toBe(true);
  });

  it("blocks write keywords", () => {
    const result = validateReadOnlySql("DELETE FROM users");
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("Blocked");
  });

  it("blocks stacked statements", () => {
    const result = validateReadOnlySql("SELECT 1; SELECT 2");
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("Stacked");
  });

  it("adds limit when missing", () => {
    const sql = enforceLimit("SELECT id FROM users", 50);
    expect(sql.toLowerCase()).toContain("limit 50");
  });
});
