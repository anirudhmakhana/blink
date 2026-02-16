const BLOCKED_KEYWORDS = [
  "insert",
  "update",
  "delete",
  "drop",
  "alter",
  "truncate",
  "create",
  "grant",
  "revoke",
  "vacuum",
  "analyze"
];

export type SqlValidationResult = {
  ok: boolean;
  reason?: string;
  sanitizedSql: string;
};

export function validateReadOnlySql(sql: string): SqlValidationResult {
  const sanitized = stripComments(sql).trim().replace(/;+\s*$/, "");
  if (!sanitized) {
    return { ok: false, reason: "Generated SQL is empty.", sanitizedSql: sanitized };
  }

  if (sanitized.includes(";")) {
    return {
      ok: false,
      reason: "Stacked SQL statements are blocked in this build.",
      sanitizedSql: sanitized
    };
  }

  const normalized = sanitized.toLowerCase();
  for (const keyword of BLOCKED_KEYWORDS) {
    const pattern = new RegExp(`\\b${keyword}\\b`, "i");
    if (pattern.test(normalized)) {
      return {
        ok: false,
        reason: `Blocked non-read-only SQL keyword detected: ${keyword}.`,
        sanitizedSql: sanitized
      };
    }
  }

  if (!/^(select|with)\b/i.test(sanitized)) {
    return {
      ok: false,
      reason: "Only SELECT/CTE read queries are allowed.",
      sanitizedSql: sanitized
    };
  }

  return { ok: true, sanitizedSql: sanitized };
}

export function enforceLimit(sql: string, maxRows: number): string {
  const withoutTrailingSemicolon = sql.trim().replace(/;+\s*$/, "");
  if (/\blimit\s+\d+\b/i.test(withoutTrailingSemicolon)) {
    return withoutTrailingSemicolon;
  }
  return `${withoutTrailingSemicolon}\nLIMIT ${maxRows}`;
}

function stripComments(input: string): string {
  return input
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--.*$/gm, " ")
    .replace(/\s+/g, " ");
}
