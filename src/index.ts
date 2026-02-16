#!/usr/bin/env node

import { runCli } from "./cli.js";

runCli().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`blink failed: ${message}`);
  process.exitCode = 1;
});
