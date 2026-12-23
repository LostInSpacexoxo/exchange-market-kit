#!/usr/bin/env node
import { runCli } from './command.js';
try {
  await runCli(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Public market data request failed');
  process.exitCode = 1;
}
