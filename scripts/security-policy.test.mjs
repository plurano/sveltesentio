import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

it('directs private reports to the repository declared in the root manifest', () => {
	const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
	const policy = readFileSync(new URL('../SECURITY.md', import.meta.url), 'utf8');
	const source = manifest.repository.url.replace(/^git\+/, '').replace(/\.git$/, '');
	const link = /\]\((https:\/\/github\.com\/[^)\s]+\/security\/advisories\/new)\)/g;
	const reports = [...policy.matchAll(link)];
	assert.deepEqual(
		reports.map((match) => match[1]),
		[`${source}/security/advisories/new`],
	);
});
