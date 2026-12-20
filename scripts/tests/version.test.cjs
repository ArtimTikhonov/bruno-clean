const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkVersion, compareVersions, releaseNotes, setVersion, validateVersion } = require('../version.cjs');

const fixture = (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bruno-version-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (name, value) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), JSON.stringify(value));
  };
  for (const filename of ['package.json', 'packages/bruno-app/package.json', 'packages/bruno-electron/package.json']) {
    write(filename, { name: filename, version: '2.1.0' });
  }
  write('package-lock.json', { version: '2.1.0', packages: {
    '': { version: '2.1.0' },
    'packages/bruno-app': { version: '2.1.0' },
    'packages/bruno-electron': { version: '2.1.0' },
    'packages/bruno-lang': { version: '0.12.0' }
  } });
  fs.writeFileSync(path.join(root, 'CHANGELOG.md'), '# Changes\n\n## [Unreleased]\n\nLater\n\n## [2.2.0-beta.1] - 2026-11-14\n\nNew feature\n\n## [2.1.0] - 2026-11-13\n\nInitial release\n\n[2.1.0]: https://example.org/\n');
  const notesDirectory = path.join(root, 'packages/bruno-app/src/components/ChangelogTab');
  fs.mkdirSync(notesDirectory, { recursive: true });
  for (const name of ['CHANGELOG.md', 'CHANGELOG.ru.md']) fs.writeFileSync(path.join(notesDirectory, name), '## Bruno 2.1.0\n\nNotes\n');
  return { root, write };
};

test('current repository versions and release notes agree', () => {
  assert.doesNotThrow(() => checkVersion(path.join(__dirname, '../..')));
});

test('rejects mismatched release tags and manifest or lockfile versions', (t) => {
  const { root, write } = fixture(t);
  assert.equal(checkVersion(root, 'fork-v2.1.0'), '2.1.0');
  assert.throws(() => checkVersion(root, 'v2.1.0'), /Tag/);
  assert.throws(() => checkVersion(root, 'fork-v2.1.1'), /Tag/);
  write('packages/bruno-app/package.json', { version: '2.0.0' });
  assert.throws(() => checkVersion(root), /bruno-app/);
  write('packages/bruno-app/package.json', { version: '2.1.0' });
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json')));
  lock.packages['packages/bruno-electron'].version = '2.0.0';
  write('package-lock.json', lock);
  assert.throws(() => checkVersion(root), /bruno-electron/);
});

test('bumps all desktop versions without changing upstream package versions', (t) => {
  const { root } = fixture(t);
  setVersion(root, '2.2.0-beta.1');
  assert.equal(checkVersion(root, 'fork-v2.2.0-beta.1'), '2.2.0-beta.1');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json')));
  assert.equal(lock.packages['packages/bruno-lang'].version, '0.12.0');
  assert.match(fs.readFileSync(path.join(root, 'packages/bruno-app/src/components/ChangelogTab/CHANGELOG.ru.md'), 'utf8'), /^## Bruno 2\.2\.0-beta\.1\n/);
  assert.throws(() => setVersion(root, '2.1.0'), /must increase/);
  assert.throws(() => setVersion(root, '2.2.0-beta.1'), /must increase/);
});

test('requires nonempty dated release notes and does not include other releases or link definitions', (t) => {
  const { root } = fixture(t);
  assert.equal(releaseNotes(root, '2.1.0'), '# Bruno 2.1.0\n\nInitial release\n');
  assert.equal(releaseNotes(root, '2.2.0-beta.1'), '# Bruno 2.2.0-beta.1\n\nNew feature\n');
  assert.throws(() => setVersion(root, '2.3.0'), /CHANGELOG/);
  fs.writeFileSync(path.join(root, 'CHANGELOG.md'), '## [2.1.0] - 2026-02-30\n\nInvalid date');
  assert.throws(() => checkVersion(root), /Invalid changelog date/);
  fs.writeFileSync(path.join(root, 'CHANGELOG.md'), '## [2.1.0] - 2026-11-13\n\n## [2.0.0] - 2026-11-12\n\nOld');
  assert.throws(() => checkVersion(root), /Empty/);
});

test('validates release identifiers and follows SemVer prerelease precedence', () => {
  for (const value of ['2.1.0', '2.2.0-beta.1', '3.0.0-rc.10', '3.0.0-alpha-beta.0']) validateVersion(value);
  for (const value of ['fork-v2.1.0', '2.1', '02.1.0', '2.1.0-01', '2.1.0+build', '2.1.0\n', undefined]) {
    assert.throws(() => validateVersion(value), /Invalid/);
  }
  const ordered = ['2.1.0-alpha', '2.1.0-alpha.1', '2.1.0-beta.2', '2.1.0-beta.11', '2.1.0-rc.1', '2.1.0', '2.1.1', '2.2.0', '3.0.0'];
  for (let i = 1; i < ordered.length; i++) assert.equal(compareVersions(ordered[i], ordered[i - 1]), 1);
  assert.equal(compareVersions('2.1.0', '2.1.0'), 0);
});

test('updates comparison and release links while keeping previous releases', (t) => {
  const { root } = fixture(t);
  const file = path.join(root, 'CHANGELOG.md');
  const repo = 'https://github.com/example/fork';
  fs.appendFileSync(file, `[Unreleased]: ${repo}/compare/fork-v2.1.0...main\n`);
  setVersion(root, '2.2.0-beta.1');
  const notes = fs.readFileSync(file, 'utf8');
  assert.ok(notes.includes(`[Unreleased]: ${repo}/compare/fork-v2.2.0-beta.1...main`));
  assert.ok(notes.includes(`[2.2.0-beta.1]: ${repo}/releases/tag/fork-v2.2.0-beta.1`));
  assert.ok(notes.includes('[2.1.0]: https://example.org/'));
});

test('rejects duplicate release sections before changing manifests', (t) => {
  const { root } = fixture(t);
  fs.appendFileSync(path.join(root, 'CHANGELOG.md'), '\n## [2.2.0-beta.1] - 2026-11-15\n\nDuplicate\n');
  assert.throws(() => setVersion(root, '2.2.0-beta.1'), /Duplicate/);
  assert.equal(checkVersion(root), '2.1.0');
});

const { execFileSync } = require('node:child_process');
const { bumpVersion, prepareRelease } = require('../prepare-release.cjs');

test('increments stable versions and resets lower components', () => {
  assert.equal(bumpVersion('2.9.19', 'patch'), '2.9.20');
  assert.equal(bumpVersion('2.9.19', 'minor'), '2.10.0');
  assert.equal(bumpVersion('2.9.19', 'major'), '3.0.0');
  assert.throws(() => bumpVersion('2.9.19', 'beta'), /Expected/);
  assert.throws(() => bumpVersion('2.9.19-beta.1', 'patch'), /prereleases/);
});

function releaseFixture(t, notes = '') {
  const { root } = fixture(t);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], { cwd: root });
  const file = path.join(root, 'CHANGELOG.md');
  fs.writeFileSync(file, `## [Unreleased]\n\n${notes}\n\n## [2.1.0] - 2026-11-13\n\nInitial release\n\n[Unreleased]: https://github.com/example/fork/compare/fork-v2.1.0...main\n`);
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-qm', 'Initial release');
  git('tag', 'fork-v2.1.0');
  return { root, git, file };
}

test('promotes curated notes and preserves in-app history', (t) => {
  const { root, git, file } = releaseFixture(t, '### Исправлено\n\n- Запуск');
  git('commit', '--allow-empty', '-qm', 'Fix startup');
  assert.equal(prepareRelease(root, 'minor', '2026-12-21'), '2.2.0');
  assert.match(fs.readFileSync(file, 'utf8'), /## \[Unreleased\]\n\n## \[2.2.0\] - 2026-12-21/);
  assert.equal(releaseNotes(root, '2.2.0'), '# Bruno 2.2.0\n\n### Исправлено\n\n- Запуск\n');
  for (const [suffix, expected] of [['.ru', 'Запуск'], ['', 'Fix startup']]) {
    const history = fs.readFileSync(path.join(root, `packages/bruno-app/src/components/ChangelogTab/CHANGELOG${suffix}.md`), 'utf8');
    assert.ok(history.includes(expected));
    assert.ok(history.endsWith('## Bruno 2.1.0\n\nNotes\n'));
  }
});

test('rejects empty and duplicate releases and falls back to escaped commit subjects', (t) => {
  const { root, git } = releaseFixture(t);
  assert.throws(() => prepareRelease(root, 'patch'), /No changes/);
  git('commit', '--allow-empty', '-qm', 'Fix <tag> [parser]');
  git('tag', 'fork-v2.1.1');
  assert.throws(() => prepareRelease(root, 'patch'), /already exists/);
  assert.equal(checkVersion(root), '2.1.0');
  git('tag', '-d', 'fork-v2.1.1');
  prepareRelease(root, 'patch');
  assert.equal(releaseNotes(root, '2.1.1'), '# Bruno 2.1.1\n\n- Fix \\<tag\\> \\[parser\\]\n');
});
