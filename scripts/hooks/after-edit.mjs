#!/usr/bin/env node
// Runs after Claude Code edits or writes a file (the PostToolUse hook in .claude/settings.json).
//
// When the file is a source of the app (under src/ of this repository or of one of its worktrees), it
//   1. rebuilds dist/index.html, so the page in the browser is never behind the source, and the build's
//      guards (text that would end an inline block early, a missing include) are reported at once;
//   2. runs scripts/design-lint.mjs on the file, which keeps colour values in src/styles/tokens.css.
// A failure is written to stderr with exit code 2: Claude Code hands that text to the model, which
// then fixes it. Everything else exits 0 and says nothing.
//
// The hook's input arrives as JSON on stdin; tool_input.file_path is the edited file. The repository
// root is found from that path (the nearest folder above it with build.mjs and src/), because a worker
// in a git worktree edits files outside the folder the session was started in.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

function input() {
  try { return JSON.parse(readFileSync(0, 'utf8')); } catch { return {}; }
}

function rootOf(file) {
  for (let dir = dirname(file), up = dirname(dir); ; dir = up, up = dirname(dir)) {
    if (existsSync(join(dir, 'build.mjs')) && existsSync(join(dir, 'src'))) return dir;
    if (up === dir) return null;
  }
}

const hook = input();
const given = hook.tool_input && hook.tool_input.file_path;
if (!given) process.exit(0);
const file = resolve(hook.cwd || process.cwd(), given);
const root = rootOf(file);
if (!root || !file.startsWith(join(root, 'src') + sep)) process.exit(0);

const problems = [];
const run = (args) => spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 20000 });

const built = run(['build.mjs']);
if (built.status !== 0) problems.push('The build fails after this edit:\n' + (built.stderr || built.stdout || '').trim());

const lint = join(root, 'scripts', 'design-lint.mjs');
if (existsSync(lint) && /\.(css|js)$/.test(file)) {
  const linted = run([lint, file]);
  if (linted.status === 1) {
    problems.push('design-lint, ' + relative(root, file) + ':\n' + (linted.stdout || '').trim() +
      '\nA colour belongs in src/styles/tokens.css as a token, written once with its light and its dark value: --x: var(--if-light, <light>) var(--if-dark, <dark>) (design/DESIGN.md, Tokens).');
  }
}

if (problems.length) {
  process.stderr.write(problems.join('\n\n') + '\n');
  process.exit(2);
}
