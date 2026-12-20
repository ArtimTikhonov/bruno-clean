const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { checkVersion, setVersion, validateVersion } = require('./version.cjs');

function bumpVersion(current, bump) {
  const index = ['major', 'minor', 'patch'].indexOf(bump);
  if (index < 0) throw new Error('Expected major, minor or patch');
  if (validateVersion(current).includes('-')) throw new Error('Use the manual release process for prereleases');
  return current.split('.').map((part, i) => i < index ? part : i === index ? BigInt(part) + 1n : 0).join('.');
}

function prepareRelease(root, bump, date = new Date().toISOString().slice(0, 10)) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const current = checkVersion(root);
  const next = bumpVersion(current, bump);
  const previous = `refs/tags/fork-v${current}`;
  git('merge-base', '--is-ancestor', previous, 'HEAD');
  if (git('tag', '--list', `fork-v${next}`)) throw new Error(`Tag fork-v${next} already exists`);
  const subjects = git('log', '--no-merges', '--format=%s', `${previous}..HEAD`);
  if (!subjects) throw new Error(`No changes since fork-v${current}`);

  const file = path.join(root, 'CHANGELOG.md');
  const old = fs.readFileSync(file, 'utf8');
  const parts = old.split(/^## \[Unreleased\]\r?$/m);
  if (parts.length !== 2 || !old.includes(`/compare/fork-v${current}...main`)) {
    throw new Error('Expected one Unreleased section and the current comparison link');
  }
  const end = parts[1].search(/^## /m);
  if (end < 0 || !parts[1].slice(end).startsWith(`## [${current}] - `) || old.includes(`## [${next}]`)) {
    throw new Error('Unexpected release order or duplicate changelog entry');
  }
  // Render commit titles as literal text, including Markdown and HTML characters.
  const commits = subjects.split('\n').map((title) => `- ${title.replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, '\\$&')}`).join('\n');
  const notes = parts[1].slice(0, end).trim() || commits;
  const changelog = `${parts[0]}## [Unreleased]\n\n## [${next}] - ${date}\n\n${notes}\n\n${parts[1].slice(end)}`;
  fs.writeFileSync(file, changelog);
  setVersion(root, next, {
    'CHANGELOG.ru.md': notes,
    'CHANGELOG.md': `### Changes\n\n${commits}`
  });
  return checkVersion(root, `fork-v${next}`);
}

if (require.main === module) {
  console.log(`Prepared Bruno ${prepareRelease(path.resolve(__dirname, '..'), process.argv[2])}`);
}

module.exports = { bumpVersion, prepareRelease };
