import { composeRecipeCount } from '#lib/docs.js';
import { allPackages, publicPackageCount, publishedVersionSummary } from '#lib/packages.js';

export function load() {
	const versions = publishedVersionSummary();
	return {
		packages: allPackages(),
		publicCount: publicPackageCount(),
		composeCount: composeRecipeCount(),
		minVersion: versions.minVersion,
		maxVersion: versions.maxVersion,
	};
}
