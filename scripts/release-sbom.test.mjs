// Holds the release to its SBOM promise (docs/principles.md §2.5): the isolated
// builder writes a CycloneDX SBOM next to the tarball, and attach uploads both
// to the GitHub release. That the SBOM is made before it is hashed, signed and
// attested, and that no builder step may fail unnoticed, is checked in
// release-build-isolation.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { isDeepStrictEqual as same } from 'node:util';
import { parse } from 'yaml';

const read = (name) =>
	readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');
const load = () => ({ builder: read('release-build.yml'), caller: read('release-please.yml') });

const HANDED_OVER = [
	'dist/*.tgz',
	'dist/sbom.cdx.json',
	'dist/checksums.txt',
	'dist/checksums.txt.sigstore.json',
];
const UPLOAD =
	/gh release upload "\$TAG"\s+"\$\{tarballs\[0\]\}"\s+dist\/sbom\.cdx\.json\s+dist\/checksums\.txt\s+dist\/checksums\.txt\.sigstore\.json\s+--clobber\s/;

/** Every reason a release could end without its SBOM; empty when none. */
function sbomFindings({ builder, caller }) {
	const { steps } = parse(builder).jobs.build;
	const settings = (action) => steps.find((step) => step.uses?.startsWith(`${action}@`))?.with;
	const upload = settings('actions/upload-artifact');
	const attach = parse(caller).jobs.attach.steps.at(-1).run.replace(/\\\n/g, ' ');
	return [
		[
			same(settings('anchore/sbom-action'), {
				format: 'cyclonedx-json',
				'output-file': 'dist/sbom.cdx.json',
				'upload-artifact': false,
			}),
			'the SBOM step does not write only dist/sbom.cdx.json as CycloneDX',
		],
		[
			same(upload?.path.trim().split('\n'), HANDED_OVER) && upload['if-no-files-found'] === 'error',
			'the builder does not hand over the SBOM',
		],
		[UPLOAD.test(attach), 'the SBOM is not attached to the release'],
	]
		.filter(([holds]) => !holds)
		.map(([, finding]) => finding);
}

const WRONG_STEP = 'the SBOM step does not write only dist/sbom.cdx.json as CycloneDX';
const PLANTED = [
	[WRONG_STEP, 'builder', 'format: cyclonedx-json', 'format: spdx-json'],
	[WRONG_STEP, 'builder', 'upload-artifact: false', 'upload-artifact: true'],
	[WRONG_STEP, 'builder', 'output-file: dist/sbom.cdx.json', 'output-file: sbom.cdx.json'],
	[
		'the builder does not hand over the SBOM',
		'builder',
		/(dist\/\*\.tgz\n) +dist\/sbom\.cdx\.json\n/,
		'$1',
	],
	[
		'the builder does not hand over the SBOM',
		'builder',
		'if-no-files-found: error',
		'if-no-files-found: warn',
	],
	['the SBOM is not attached to the release', 'caller', / +dist\/sbom\.cdx\.json \\\n/, ''],
];

describe('release SBOM', () => {
	it('reaches the GitHub release', () => {
		assert.deepEqual(sbomFindings(load()), []);
	});

	for (const [index, [finding, file, from, to]] of PLANTED.entries()) {
		it(`refuses defect ${index + 1}: ${finding}`, () => {
			const sources = load();
			const planted = sources[file].replace(from, to);
			assert.notEqual(planted, sources[file], 'the defect was not planted');
			assert.deepEqual(sbomFindings({ ...sources, [file]: planted }), [finding]);
		});
	}
});
