import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const repo = fileURLToPath(new URL('../', import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'exchange-market-kit-'));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
function run(command, args, cwd) {
  return execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}
try {
  run(npm, ['pack', '--pack-destination', tmp], repo);
  const clone = join(tmp, 'source');
  run('git', ['clone', '--quiet', '--no-local', '--single-branch', repo, clone], tmp);
  const sha = run('git', ['rev-parse', 'HEAD'], clone).trim();
  for (const [kind, source] of [
    ['tarball', join(tmp, 'exchange-market-kit-0.1.0.tgz')],
    ['git', 'git+' + pathToFileURL(clone).href + '#' + sha],
  ]) {
    const cwd = join(tmp, kind);
    mkdirSync(cwd);
    writeFileSync(
      join(cwd, 'package.json'),
      JSON.stringify({ name: 'market-kit-consumer', private: true, type: 'module' }),
    );
    run(
      npm,
      [
        'install',
        '--no-audit',
        '--no-fund',
        ...(kind === 'tarball' ? ['--ignore-scripts'] : []),
        source,
      ],
      cwd,
    );
    const help = run(
      join(
        cwd,
        'node_modules',
        '.bin',
        process.platform === 'win32' ? 'exchange-market-kit.cmd' : 'exchange-market-kit',
      ),
      ['--help'],
      cwd,
    );
    assert.ok(help.includes('hyperliquid') && help.includes('stream'));
    run(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import assert from 'node:assert/strict';
      import * as kit from 'exchange-market-kit';
      assert.equal(kit.exchanges.length,10);
      assert.equal(kit.toExchangeSymbol('coinbase','BTC-PERP'),'BTC_USDC-PERPETUAL');
      for(const name of ['fetchTicker','fetchCandles','fetchOpenInterest','fetchMarkIndexPrice','createMarketStream']) assert.equal(typeof kit[name],'function');
    `,
      ],
      cwd,
    );
    console.log(kind + ' install, CLI and ESM import passed');
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
