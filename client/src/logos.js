// The two official USAM logo files (exact kit copies, docs/SHARED_KIT.md) with their real pixel sizes.
// Plain module (no JSX) so tests/logo.test.mjs can import it in Node.
export const LOGOS = {
  nav: {src: '/brand/usam-navigation-logo.png', width: 1000, height: 559, loading: 'eager'},
  full: {src: '/brand/usam-logo.png', width: 900, height: 491, loading: 'lazy'},
};
