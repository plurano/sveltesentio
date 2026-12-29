import type { PageLoad } from './$types';

// GitHub Pages serves this page under every missing address, with nothing in it that says so:
// in the browser its status is 200 and its route is the one of the address. This mark stays.
export const load: PageLoad = () => ({ hasNoAddress: true });
