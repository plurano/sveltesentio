// Holds the release workflows to SLSA Build Level 3 (docs/principles.md §2.5):
// release-build.yml builds, signs and attests alone, without caches, secrets or
// foreign artifacts, and release-please.yml publishes nothing but the tarball
// it verified. A change that breaks one of the rules lowers the level of every
// later release without any failing run, so the rules are checked here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { isDeepStrictEqual as same } from 'node:util';
import { parse } from 'yaml';

const read = (name) =>
	readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');
const load = () => ({
	builder: read('release-build.yml'),
	caller: read('release-please.yml'),
	guide: readFileSync(new URL('../SECURITY.md', import.meta.url), 'utf8'),
});

const TAG_ONLY =
	"${{ github.event_name == 'workflow_dispatch' && startsWith(github.ref, 'refs/tags/') }}";
const BUILDER = './.github/workflows/release-build.yml';

const runs = (pattern) => (step) => pattern.test(step.run ?? '');
const uses = (action) => (step) => (step.uses ?? '').startsWith(`${action}@`);
/** A step that can be skipped, or whose failure is ignored, proves nothing. */
const binding = (step) =>
	step !== undefined && step.if === undefined && step['continue-on-error'] === undefined;
/** The commands of a script, with backslash-continued lines joined. */
const lines = (script) =>
	script
		.replace(/\s*\\\n\s*/g, ' ')
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line !== '');
const commands = (step) => lines(step?.run ?? '');
/** Whether the block stands in the script as one unbroken run of commands. */
const holdsBlock = (script, block) =>
	script.some((_, at) => same(script.slice(at, at + block.length), block));

const isReleaseCheck = (step) => step.name === 'Check the caller, the tag and the package';
const ON_MAIN = 'git merge-base --is-ancestor HEAD refs/remotes/origin/main || {';

/** The order in which release-build.yml must work; each step exists once. */
const BUILD_ORDER = [
	uses('actions/checkout'),
	(step) => isReleaseCheck(step) && commands(step).includes(ON_MAIN),
	runs(/^pnpm install --frozen-lockfile$/),
	runs(/^pnpm build$/),
	runs(/^pnpm --dir "\$PACKAGE_PATH" pack --pack-destination "\$GITHUB_WORKSPACE\/dist"$/m),
	uses('anchore/sbom-action'),
	runs(/sha256sum "\$\{tarballs\[0\]\}" sbom\.cdx\.json >checksums\.txt$/m),
	runs(
		/^cosign sign-blob --yes --bundle dist\/checksums\.txt\.sigstore\.json dist\/checksums\.txt$/,
	),
	uses('actions/attest-build-provenance'),
	uses('actions/upload-artifact'),
];

function inOrder(steps, order) {
	const places = order.map((matches) => steps.flatMap((step, at) => (matches(step) ? [at] : [])));
	return places.every(
		([at, ...more], index) =>
			at !== undefined && more.length === 0 && (index === 0 || at > places[index - 1][0]),
	);
}

const usesCache = (step) =>
	/\bcache\b/i.test(step.uses ?? '') || Object.hasOwn(step.with ?? {}, 'cache');
const fetchesFiles = (step) =>
	uses('actions/download-artifact')(step) || runs(/\bgh (run|release) download\b/)(step);

/** The signed identity is the tag alone, so a caller must not choose another package for it. */
const TAG_CHECKS = [
	'configured="$(jq -er --arg path "$PACKAGE_PATH" \'.packages[$path]["package-name"]\' release-please-config.json)"',
	'packed="$(jq -r \'"\\(.name)@\\(.version)"\' "$PACKAGE_PATH/package.json")"',
	'if [ "$GITHUB_REF_TYPE" != "tag" ] || [ "$PACKAGE_PATH" != "packages/${GITHUB_REF_NAME%-v*}" ]; then',
	'if [ "$configured" != "$NAME" ] || [ "$packed" != "$NAME@${GITHUB_REF_NAME##*-v}" ]; then',
];
const CALLER_CHECK = 'if [ "$GITHUB_REPOSITORY" != "plurano/sveltesentio" ]; then';
const GUARDS = [CALLER_CHECK, ...TAG_CHECKS.filter((line) => line.startsWith('if ')), ON_MAIN];
/** Whether the branch behind a check holds its message and then ends the step. */
const refuses = (script, guard) => {
	const [message, exit, end] = script.slice(script.indexOf(guard) + 1);
	return message?.startsWith('echo "::error::') && exit === 'exit 1' && /^(fi|\})$/.test(end);
};

function builderRules(source) {
	const workflow = parse(source);
	const jobs = Object.values(workflow.jobs);
	const [{ steps, ...job }] = jobs;
	const settings = (action) => steps.find(uses(action))?.with ?? {};
	const releaseCheck = commands(steps.find(isReleaseCheck));
	return [
		[same(Object.keys(workflow.on), ['workflow_call']), 'the builder has another trigger'],
		[jobs.length === 1, 'the builder has more than one job'],
		[/^ubuntu-[\d.]+$/.test(job['runs-on']), 'the builder leaves the hosted runners'],
		[
			same(job.permissions, { contents: 'read', 'id-token': 'write', attestations: 'write' }),
			'the builder has other permissions',
		],
		[!/\bsecrets\b/.test(source), 'the builder names secrets'],
		[!steps.some(usesCache), 'the builder uses a cache'],
		[!steps.some(fetchesFiles), 'the builder takes files from elsewhere'],
		[steps.every(binding), 'a builder step can be skipped or can fail unnoticed'],
		[inOrder(steps, BUILD_ORDER), 'the builder steps are missing or out of order'],
		[
			same(settings('actions/attest-build-provenance'), {
				'subject-checksums': 'dist/checksums.txt',
			}),
			'the attestation covers something else than the release files',
		],
		[
			!Object.hasOwn(settings('actions/checkout'), 'ref'),
			'the builder checks out another ref than the tag',
		],
		[!steps.some(runs(/\$\{\{/)), 'expression inside a build script'],
		[
			TAG_CHECKS.every((line) => releaseCheck.includes(line)),
			'the builder signs a package its tag does not name',
		],
		[releaseCheck[0] === CALLER_CHECK, 'the builder signs for another repository'],
		[
			GUARDS.every((guard) => !releaseCheck.includes(guard) || refuses(releaseCheck, guard)),
			'the builder reports a wrong release and goes on',
		],
	];
}

const CHECKSUMS = '(cd dist && sha256sum --check --strict checksums.txt)';
const SUBJECTS = 'for subject in "$tarball" dist/sbom.cdx.json; do';
const PROVENANCE = [
	'gh attestation verify "$subject"',
	'--repo "$GITHUB_REPOSITORY"',
	'--signer-workflow "$GITHUB_REPOSITORY/.github/workflows/release-build.yml"',
	'--source-ref "$GITHUB_REF"',
	'--source-digest "$GITHUB_SHA"',
	'--deny-self-hosted-runners',
].join(' ');
const SIGNATURE = [
	'cosign verify-blob',
	'--bundle dist/checksums.txt.sigstore.json',
	'--certificate-identity "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/.github/workflows/release-build.yml@$GITHUB_REF"',
	'--certificate-oidc-issuer https://token.actions.githubusercontent.com',
	'--certificate-github-workflow-repository "$GITHUB_REPOSITORY"',
	'--certificate-github-workflow-ref "$GITHUB_REF"',
	'--certificate-github-workflow-sha "$GITHUB_SHA"',
	'dist/checksums.txt',
].join(' ');
const SUBJECT_LIST = [
	'tarball_name="${tarball#dist/}"',
	'expected_subjects="$(printf \'%s\\n\' "$tarball_name" sbom.cdx.json | sort)"',
	'actual_subjects="$(awk \'NF != 2 { exit 1 } { print $2 }\' dist/checksums.txt | sort)"',
	'if [ "$actual_subjects" != "$expected_subjects" ]; then',
	'echo "::error::dist/checksums.txt does not list exactly $tarball_name and sbom.cdx.json"',
	'exit 1',
	'fi',
];
const PACKED = [
	'expected="$EXPECTED_NAME@${GITHUB_REF_NAME##*-v}"',
	'packed="$(tar -xzOf "$tarball" package/package.json | jq -r \'"\\(.name)@\\(.version)"\')"',
	'if [ "$packed" != "$expected" ]; then',
	'echo "::error::The tarball holds $packed, expected $expected"',
	'exit 1',
	'fi',
];
const PUBLISH_COMMANDS = [
	'state="$(node scripts/release-tarball-check.mjs "$TARBALL")"',
	'if [ "$state" = "absent" ]; then',
	'pnpm publish "$TARBALL" --provenance --no-git-checks --access public',
	'node scripts/release-tarball-check.mjs --wait "$TARBALL"',
	'elif [ "$state" != "present" ]; then',
	'echo "::error::Unexpected tarball check state: $state"',
	'exit 1',
	'fi',
];

const isPublish = runs(/\bpublish\b/);
const buildsFiles = (step) =>
	usesCache(step) ||
	uses('actions/attest-build-provenance')(step) ||
	runs(/\bpnpm (install|build|pack)\b/)(step);

function publishRules({ steps, ...job }) {
	const verify = steps.find((step) => step.id === 'verify');
	const verified = commands(verify);
	const publish = steps.find(isPublish);
	const order = [uses('actions/download-artifact'), (step) => step === verify, isPublish];
	return [
		[
			same(job.needs, ['identify', 'build']) && job.if === TAG_ONLY,
			'publish does not wait for the builder',
		],
		[
			same(job.permissions, { contents: 'read', 'id-token': 'write', attestations: 'read' }),
			'publish has other permissions',
		],
		[!steps.some(buildsFiles), 'publish builds or restores files itself'],
		[binding(verify) && inOrder(steps, order), 'publish does not verify what it downloads'],
		[verified.includes(CHECKSUMS), 'publish does not check the checksums'],
		[
			verified[verified.indexOf(SUBJECTS) + 1] === PROVENANCE,
			'publish does not check the provenance',
		],
		[verified[0] === 'set -o pipefail', 'publish ignores a failed command inside a pipe'],
		[holdsBlock(verified, SUBJECT_LIST), 'publish does not check which files the checksums cover'],
		[holdsBlock(verified, PACKED), 'publish does not check the packed name and version'],
		[verified.includes(SIGNATURE), 'publish does not check the signature'],
		[
			binding(publish) &&
				publish.env.TARBALL === '${{ steps.verify.outputs.tarball }}' &&
				same(commands(publish), PUBLISH_COMMANDS),
			'publish sends something else than the verified tarball',
		],
	];
}

/** release-please cuts drafts, so a release shows only once its files are attached. */
const SHOW_RELEASE =
	'gh release edit "$TAG" --verify-tag --draft=false --repo "$GITHUB_REPOSITORY"';

function attachRules({ steps, ...job }) {
	const download = steps[0];
	const upload = steps.at(-1);
	return [
		[
			same(job.needs, ['identify', 'publish']) && job.if === TAG_ONLY,
			'attach does not wait for publish',
		],
		[same(job.permissions, { contents: 'write' }), 'attach has other permissions'],
		[
			same(job.concurrency, {
				group: 'release-attach-${{ github.ref }}',
				'cancel-in-progress': false,
			}),
			'attach does not have one group per tag',
		],
		[
			steps.length === 2 &&
				steps.every(binding) &&
				uses('actions/download-artifact')(download) &&
				!runs(/\b(node|pnpm|npm|git)\b/)(upload) &&
				commands(upload).includes(CHECKSUMS),
			'attach does more than upload the checked files',
		],
		[commands(upload).at(-1) === SHOW_RELEASE, 'attach does not show the finished release last'],
	];
}

function callerRules(source) {
	const { build, publish, attach } = parse(source).jobs;
	const bareCall = {
		needs: 'identify',
		if: TAG_ONLY,
		permissions: { contents: 'read', 'id-token': 'write', attestations: 'write' },
		uses: BUILDER,
		with: {
			name: '${{ needs.identify.outputs.name }}',
			path: '${{ needs.identify.outputs.path }}',
		},
	};
	return [
		[same(build, bareCall), 'the build job is not the bare call of the builder'],
		...publishRules(publish),
		...attachRules(attach),
	];
}

const attestationCommand = (file) =>
	[
		`gh attestation verify ${file}`,
		'--repo plurano/sveltesentio',
		'--signer-workflow plurano/sveltesentio/.github/workflows/release-build.yml',
		'--source-ref "refs/tags/$TAG"',
		'--deny-self-hosted-runners',
	].join(' ');
/** What a user runs on the release files; as strict as publish, except for the commit. */
const GUIDE_COMMANDS = [
	'sha256sum --check --strict checksums.txt',
	[
		'cosign verify-blob',
		'--bundle checksums.txt.sigstore.json',
		'--certificate-identity "https://github.com/plurano/sveltesentio/.github/workflows/release-build.yml@refs/tags/$TAG"',
		'--certificate-oidc-issuer "https://token.actions.githubusercontent.com"',
		'--certificate-github-workflow-repository plurano/sveltesentio',
		'--certificate-github-workflow-ref "refs/tags/$TAG"',
		'checksums.txt',
	].join(' '),
	attestationCommand('"$TARBALL"'),
	attestationCommand('sbom.cdx.json'),
];

const guideRules = (guide) => [
	[holdsBlock(lines(guide), GUIDE_COMMANDS), 'SECURITY.md checks less than it promises'],
];

/** Every rule the workflows and the guide break; empty when releases stay isolated. */
function isolationFindings({ builder, caller, guide }) {
	return [...builderRules(builder), ...callerRules(caller), ...guideRules(guide)]
		.filter(([holds]) => !holds)
		.map(([, finding]) => finding);
}

const BUILD_STEP = '      - run: pnpm build\n';
const DOWNLOAD_STEP = '    steps:\n      - name: Download release files';

/** One defect per case: the finding, the text to replace, its replacement. */
const BUILDER_DEFECTS = [
	[
		'the builder has another trigger',
		'  workflow_call:\n',
		'  workflow_dispatch:\n  workflow_call:\n',
	],
	[
		'the builder has more than one job',
		/$/,
		'\n  other:\n    runs-on: ubuntu-26.04\n    steps: []\n',
	],
	['the builder leaves the hosted runners', 'runs-on: ubuntu-26.04', 'runs-on: self-hosted'],
	[
		'the builder has other permissions',
		'      id-token: write\n',
		'      id-token: write\n      packages: write\n',
	],
	[
		'the builder names secrets',
		'NAME: ${{ inputs.name }}',
		'NAME: ${{ inputs.name }}\n          TOKEN: ${{ secrets.NPM_TOKEN }}',
	],
	['the builder uses a cache', "node-version: '26'", "node-version: '26'\n          cache: pnpm"],
	['the builder uses a cache', BUILD_STEP, `      - uses: actions/cache@v1\n${BUILD_STEP}`],
	[
		'the builder takes files from elsewhere',
		BUILD_STEP,
		`      - uses: actions/download-artifact@v1\n${BUILD_STEP}`,
	],
	[
		'a builder step can be skipped or can fail unnoticed',
		BUILD_STEP,
		`${BUILD_STEP}        continue-on-error: true\n`,
	],
	['the builder steps are missing or out of order', /( {6}- run: pnpm build\n)([\s\S]*)$/, '$2$1'],
	[
		'the builder steps are missing or out of order',
		/ {6}- name: Sign checksums with cosign\n.*\n/,
		'',
	],
	[
		'the attestation covers something else than the release files',
		'subject-checksums: dist/checksums.txt',
		"subject-path: 'packages/*/src/**'",
	],
	[
		'the builder checks out another ref than the tag',
		'persist-credentials: false',
		'persist-credentials: false\n          ref: main',
	],
	['expression inside a build script', 'rm -rf dist\n', 'rm -rf "${{ inputs.name }}"\n'],
	['the builder signs a package its tag does not name', '"$GITHUB_REF_TYPE" != "tag"', 'false'],
	['the builder signs a package its tag does not name', '"$configured" != "$NAME"', 'false'],
	['the builder signs a package its tag does not name', /packed="\$\(jq .*\n/, 'packed="$NAME"\n'],
	['the builder signs a package its tag does not name', 'jq -er --arg', 'jq -r --arg'],
	['the builder signs for another repository', '"$GITHUB_REPOSITORY" != ', '"" = '],
	...[
		'only, not of $GITHUB_REPOSITORY"',
		'tag of $PACKAGE_PATH"',
		'of $GITHUB_REF_NAME"',
		'on main"',
	].map((message) => [
		'the builder reports a wrong release and goes on',
		`${message}\n            exit 1\n`,
		`${message}\n            true\n`,
	]),
	['the builder steps are missing or out of order', 'git merge-base --is-ancestor HEAD', 'true'],
	[
		'the builder steps are missing or out of order',
		/( {6}# Runs before any code[\s\S]*?\n {10}\}\n)([\s\S]*?- run: pnpm build\n)/,
		'$2$1',
	],
];

const CALLER_DEFECTS = [
	[
		'the build job is not the bare call of the builder',
		`uses: ${BUILDER}\n`,
		`uses: ${BUILDER}\n    secrets: inherit\n`,
	],
	['publish does not wait for the builder', 'needs: [identify, build]', 'needs: [identify]'],
	['publish has other permissions', 'attestations: read', 'attestations: write'],
	[
		'publish builds or restores files itself',
		'      - name: Download release files\n',
		'      - run: pnpm install\n      - name: Download release files\n',
	],
	[
		'publish builds or restores files itself',
		'      - name: Download release files\n',
		'      - uses: actions/attest-build-provenance@v1\n      - name: Download release files\n',
	],
	[
		'publish does not verify what it downloads',
		'id: verify\n',
		'id: verify\n        continue-on-error: true\n',
	],
	['publish does not check the checksums', '--check --strict', '--check'],
	['publish does not check the provenance', '--source-ref "$GITHUB_REF"', '--source-ref main'],
	['publish does not check the provenance', '--source-digest "$GITHUB_SHA"', '--source-digest x'],
	['publish does not check the provenance', 'in "$tarball" dist/sbom.cdx.json;', 'in "$tarball";'],
	['publish ignores a failed command inside a pipe', /set -o pipefail\n/, ':\n'],
	['publish does not check the packed name and version', '"$packed" != "$expected"', 'false'],
	[
		'publish does not check the packed name and version',
		/packed="\$\(tar .*\n/,
		'packed="$expected"\n',
	],
	['publish does not check which files the checksums cover', 'NF != 2 { exit 1 } ', ''],
	[
		'publish does not check which files the checksums cover',
		'"$actual_subjects" != "$expected_subjects"',
		'false',
	],
	['publish does not check the provenance', / \\\n +--deny-self-hosted-runners/, ''],
	[
		'attach does not have one group per tag',
		'release-attach-${{ github.ref }}',
		'release-attach-${{ needs.identify.outputs.name }}',
	],
	['publish does not check the signature', / +--certificate-github-workflow-repository .*\n/, ''],
	['publish does not check the signature', / +--certificate-github-workflow-ref .*\n/, ''],
	[
		'publish does not check the signature',
		'--certificate-github-workflow-sha "$GITHUB_SHA"',
		'--certificate-github-workflow-sha x',
	],
	[
		'publish does not check the signature',
		'--certificate-identity ',
		'--certificate-identity-regexp ',
	],
	[
		'publish sends something else than the verified tarball',
		'pnpm publish "$TARBALL"',
		'pnpm -r publish',
	],
	[
		'publish sends something else than the verified tarball',
		'${{ steps.verify.outputs.tarball }}',
		'dist/other.tgz',
	],
	['attach does not wait for publish', 'needs: [identify, publish]', 'needs: [identify, build]'],
	[
		'attach has other permissions',
		`      contents: write\n${DOWNLOAD_STEP}`,
		`      contents: write\n      id-token: write\n${DOWNLOAD_STEP}`,
	],
	['attach does not show the finished release last', / +gh release edit .*\n/, ''],
	[
		'attach does more than upload the checked files',
		'      - name: Attach release files',
		'      - uses: actions/checkout@v1\n      - name: Attach release files',
	],
];

const GUIDE_DEFECTS = [
	/ +--certificate-github-workflow-repository .*\n/,
	/ +--certificate-github-workflow-ref .*\n/,
	/ \\\n +--deny-self-hosted-runners/,
	/ \\\n +--deny-self-hosted-runners(?=\n```)/,
].map((option) => ['SECURITY.md checks less than it promises', option, '']);

describe('isolated release build', () => {
	it('holds in release-build.yml, release-please.yml and SECURITY.md', () => {
		assert.deepEqual(isolationFindings(load()), []);
	});

	const refuses = (file, defects) => {
		for (const [index, [finding, from, to]] of defects.entries()) {
			it(`refuses ${file} defect ${index + 1}: ${finding}`, () => {
				const sources = load();
				const planted = sources[file].replace(from, to);
				assert.notEqual(planted, sources[file], 'the defect was not planted');
				assert.deepEqual(isolationFindings({ ...sources, [file]: planted }), [finding]);
			});
		}
	};
	refuses('builder', BUILDER_DEFECTS);
	refuses('caller', CALLER_DEFECTS);
	refuses('guide', GUIDE_DEFECTS);
});
