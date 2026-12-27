/**
 * Build-time package index.
 *
 * Every `packages/*‍/package.json` is globbed eagerly and reduced to the
 * fields the landing page needs. Keeping it data-driven means the index
 * tracks the workspace automatically — no hand-maintained list to drift.
 */
interface RawManifest {
	name?: unknown;
	version?: unknown;
	description?: unknown;
	private?: unknown;
}

// Typed through the glob's type parameter rather than a trailing `as`. The cast
// form is load-bearing here — without it `manifest` is `unknown` and every field
// read fails — but `@typescript-eslint/no-unnecessary-type-assertion` reports it
// as redundant, so the parameter states the same thing where the rule agrees.
const manifests = import.meta.glob<RawManifest>('../../../../packages/*/package.json', {
	import: 'default',
	eager: true,
});

/** One `@sveltesentio/*` workspace package. */
export interface PackageEntry {
	name: string;
	version: string;
	description: string;
	npmUrl: string;
	isPrivate: boolean;
}

export interface PublishedVersionSummary {
	minVersion: string;
	maxVersion: string;
}

const UNRELEASED_VERSION = '0.0.0';

function asString(value: unknown, fallback: string): string {
	return typeof value === 'string' ? value : fallback;
}

function parseVersionTuple(version: string): [number, number, number] {
	const [major = '0', minor = '0', patch = '0'] = version.split('.');
	return [
		Number.parseInt(major, 10) || 0,
		Number.parseInt(minor, 10) || 0,
		Number.parseInt(patch, 10) || 0,
	];
}

function compareVersions(a: string, b: string): number {
	const [aMaj, aMin, aPat] = parseVersionTuple(a);
	const [bMaj, bMin, bPat] = parseVersionTuple(b);
	if (aMaj !== bMaj) return aMaj - bMaj;
	if (aMin !== bMin) return aMin - bMin;
	return aPat - bPat;
}

function buildPackages(): PackageEntry[] {
	const out: PackageEntry[] = [];
	for (const manifest of Object.values(manifests)) {
		const name = asString(manifest.name, '');
		if (name === '') continue;
		out.push({
			name,
			version: asString(manifest.version, '0.0.0'),
			description: asString(manifest.description, ''),
			npmUrl: `https://www.npmjs.com/package/${name}`,
			// 0.0.0 marks a package that has had no release yet, so npm does not know it.
			isPrivate: manifest.private === true || manifest.version === UNRELEASED_VERSION,
		});
	}
	out.sort((a, b) => a.name.localeCompare(b.name));
	return out;
}

const packages = buildPackages();

/** All `@sveltesentio/*` packages, name-sorted. */
export function allPackages(): PackageEntry[] {
	return packages;
}

/** Count of public (npm-published) packages. */
export function publicPackageCount(): number {
	return packages.filter((pkg) => !pkg.isPrivate).length;
}

/** Lowest and highest version across published packages, computed from `package.json`. */
export function publishedVersionSummary(): PublishedVersionSummary {
	const versions = packages
		.filter((pkg) => !pkg.isPrivate)
		.map((pkg) => pkg.version)
		.sort(compareVersions);
	return {
		minVersion: versions[0] ?? '0.0.0',
		maxVersion: versions.at(-1) ?? '0.0.0',
	};
}
