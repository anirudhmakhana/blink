export function renderRows(rows: Array<Record<string, unknown>>, maxDisplayRows = 20): void {
  if (rows.length === 0) {
    console.log("(no rows)");
    return;
  }

  const visibleRows = rows.slice(0, maxDisplayRows);
  console.table(visibleRows);
  if (rows.length > maxDisplayRows) {
    console.log(`Showing ${maxDisplayRows}/${rows.length} rows`);
  }
}
