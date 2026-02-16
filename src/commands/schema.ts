import { printNotImplemented } from "./shared.js";

export type SchemaOptions = {
  conn?: string;
  refresh?: boolean;
  summary?: boolean;
  includeRowCounts?: boolean;
};

export async function runSchema(_options: SchemaOptions): Promise<void> {
  printNotImplemented("blink schema", "M1");
}
