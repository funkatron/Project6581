// U11: the redesigned interface is the only one. index.html sets data-ui="2" and
// links the v2 stylesheets (listed here for tests); ?ui= and the Prefs switch are gone.

/** The stylesheets v2 adds on top of the base ones, in index.html order. */
export const UI2_STYLESHEETS=[
 './src/ui2/tokens.css?v=0.63.10+20261205T190942119Z',
 './src/ui2/components.css?v=0.63.10+20261205T190942119Z',
 './src/ui2/components-local.css?v=0.63.10+20261205T190942119Z',
 './src/ui2/shell.css?v=0.63.10+20261205T190942119Z',
 './src/ui2/pages.css?v=0.63.10+20261205T190942119Z'
];

/** Whether `?gallery=1` asks for the v2 component gallery. */
export function ui2GalleryRequested(search=globalThis.location?.search??''){
 return new URLSearchParams(search).get('gallery')==='1';
}
