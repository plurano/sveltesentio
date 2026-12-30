export type {
	HlsRendition,
	PickRenditionOptions,
	MediaSessionArtwork,
	MediaSessionMetadataInit,
	MediaSessionMetadata,
	PlaybackStatus,
	PlaybackEvent,
	PlaybackState,
	HlsLike,
	HlsConstructorLike,
	HlsAttachmentOptions,
	HlsAttachment,
} from './player.js';
export {
	pickRendition,
	buildMediaSessionMetadata,
	initialPlaybackState,
	playbackReducer,
	createHlsAttachment,
} from './player.js';

export type {
	SrcWidthTemplate,
	SrcSetCandidate,
	SrcSetOptions,
	SizesRule,
	BuildSizesOptions,
	ResponsiveImageAttrs,
	BuildResponsiveImageOptions,
} from './image.js';
export { buildSrcSet, buildSrcSetCandidates, buildSizes, buildResponsiveImage } from './image.js';

export type { MediaTrack } from './player-controls.js';
export { assertCaptionsContract, formatMediaTime } from './player-controls.js';

export type {
	CarouselPreset,
	CarouselOrientation,
	EmblaOptionsLike,
	EmblaParameterLike,
	CarouselOptionsInput,
} from './carousel.js';
export {
	buildCarouselOptions,
	navButtonTargetPx,
	carouselPrefersReducedMotion,
} from './carousel.js';

export type { LqipPlaceholder, ImageLoadingPriority, ImageLoadingAttrs } from './lqip.js';
export { buildPlaceholderStyle, resolveAspectRatio, imageLoadingAttrs } from './lqip.js';
