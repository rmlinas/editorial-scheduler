#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { planFromJson } from '../src/plan.mjs';
import { planToCsv } from '../src/csv.mjs';
import { ConfigError } from '../src/config.mjs';

function usage() {
  return 'Usage: editorial-scheduler INPUT --format json|csv';
}

function parseArgs(argv) {
  let input;
  let format;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--format') {
      format = argv[index + 1];
      index += 1;
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`unknown option: ${arg}`);
    }
    if (input) {
      throw new Error('expected a single INPUT file');
    }
    input = arg;
  }
  if (!input) throw new Error('missing INPUT file');
  if (format !== 'json' && format !== 'csv') {
    throw new Error('format must be json or csv');
  }
  return { input, format };
}

function main(argv) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${error.message}\n${usage()}\n`);
    process.exit(2);
  }

  let text;
  try {
    text = readFileSync(parsed.input, 'utf8');
  } catch {
    process.stderr.write(`cannot read input: ${parsed.input}\n`);
    process.exit(2);
  }

  let plan;
  try {
    plan = planFromJson(text);
  } catch (error) {
    const message = error instanceof ConfigError ? error.message : 'invalid input';
    process.stderr.write(`${message}\n`);
    process.exit(2);
  }

  if (parsed.format === 'json') {
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  } else {
    process.stdout.write(planToCsv(plan));
  }
  process.exit(plan.overflow.length > 0 ? 1 : 0);
}

main(process.argv.slice(2));
