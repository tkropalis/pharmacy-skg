/*
 * Runs synchronously in <head> of the two home addresses (layouts/Base.astro), before lang.js and
 * the analytics script. A poster's QR code opens "/#poster=K7M&lat=…&lon=…" (api/poster.ts): this
 * keeps it for the tab (lib/poster.ts reads it) and cleans the address, so the poster's position
 * is never part of an address that is counted, bookmarked or shared.
 */
(function () {
  if (location.hash.indexOf('#poster=') !== 0) return;
  try {
    sessionStorage.setItem('pharmacy-skg:poster', location.hash.slice(1) + '&new=1');
  } catch {
    // Site data is blocked: the home screen opens as usual.
  }
  history.replaceState(history.state, '', location.pathname + location.search);
})();
