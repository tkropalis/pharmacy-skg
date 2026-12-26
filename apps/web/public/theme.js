/*
 * Light or dark. Runs synchronously in <head> (layouts/Base.astro), like stale-check.js, so the
 * first paint already has the right colours (the CSP allows no inline script). Light unless the
 * person chose otherwise in the footer: "dark", or "auto" (dark after sunset where the person is
 * or when the device asks for dark). The choice is remembered on the device. It sets
 * <html data-theme> ("light" or "dark") and data-theme-choice ("light", "dark" or "auto"),
 * checks again every minute and when the page comes back, and offers
 * window.pharmacyTheme.set(choice) to the footer's buttons. The sun's height is lib/sun.ts
 * (sun.test.ts keeps the two in step); the place is the position remembered on the device
 * (lib/memory.ts), or the centre of Thessaloniki.
 *
 * It also sets <html data-season> on the holidays (docs/decisions.md, Holiday logo): "christmas"
 * from 15 to 30 December, "new-year" from 31 December to 6 January, in Athens, and nothing on any
 * other day. The logo's hat (components/SiteHeader.astro) and the browser tab's icon follow it.
 * The date is read on the device, so cached pages and open tabs change, and change back, too.
 */
(function () {
  var KEY = 'pharmacy-skg:theme';
  var POSITION_KEY = 'pharmacy-skg:last-position';
  var CENTRE = { lat: 40.6401, lon: 22.9444 };
  var RAD = Math.PI / 180;
  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function sunElevation(time, lat, lon) {
    var d = time / 86400000 - 10957.5;
    var g = RAD * (357.529 + 0.98560028 * d);
    var q = 280.459 + 0.98564736 * d;
    var ecliptic = RAD * (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g));
    var obliquity = RAD * (23.439 - 0.00000036 * d);
    var declination = Math.asin(Math.sin(obliquity) * Math.sin(ecliptic));
    var ascension = Math.atan2(Math.cos(obliquity) * Math.sin(ecliptic), Math.cos(ecliptic));
    var sidereal = (18.697374558 + 24.06570982441908 * d) % 24;
    var hourAngle = RAD * (sidereal * 15 + lon) - ascension;
    var latitude = RAD * lat;
    return (
      Math.asin(
        Math.sin(latitude) * Math.sin(declination) +
          Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle),
      ) / RAD
    );
  }

  /** Where the sun is measured: the remembered position, or the centre. */
  function place() {
    try {
      var value = JSON.parse(localStorage.getItem(POSITION_KEY) || 'null');
      if (
        value &&
        typeof value.lat === 'number' &&
        typeof value.lon === 'number' &&
        Math.abs(value.lat) <= 90 &&
        Math.abs(value.lon) <= 180
      ) {
        return value;
      }
    } catch {
      // Nothing usable remembered.
    }
    return CENTRE;
  }

  function sunIsDown() {
    var here = place();
    return sunElevation(Date.now(), here.lat, here.lon) < -0.833;
  }

  /** Where the choice is kept when the browser keeps nothing (private window, blocked data). */
  var unsaved = 'light';

  /** The person's choice: "light" (the default), "dark" or "auto". */
  function choice() {
    var value;
    try {
      value = localStorage.getItem(KEY);
    } catch {
      value = unsaved;
    }
    return value === 'dark' || value === 'auto' ? value : 'light';
  }

  /** The browser tab's icon in each season: favicon.svg with the logo's hat, room made for it. */
  function hatIcon(viewBox, hat) {
    return (
      'data:image/svg+xml,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
          viewBox +
          '"><rect width="32" height="32" rx="6" fill="#0b7a43"/>' +
          '<path d="M13 6h6v7h7v6h-7v7h-6v-7H6v-6h7z" fill="#fff"/>' +
          hat +
          '</svg>',
      )
    );
  }

  var ICON = '/favicon.svg';
  var SEASON_ICONS = {
    christmas: hatIcon(
      '-3 -7 39 39',
      '<g transform="translate(22 4) rotate(26)"><path d="M-6-1C-5.8-6.5-2.5-10.8 2.5-10.5c4.3.3 7 3.5 7.3 8.5L6-1z" fill="#d0312d"/>' +
        '<path d="M-5.2 0H4.7M9-.8h0" stroke="#fff" stroke-width="4.8" stroke-linecap="round"/></g>',
    ),
    'new-year': hatIcon(
      '-4 -9.5 41.5 41.5',
      '<g transform="translate(22.5 4.5) rotate(26)"><path d="M-6-.5-.9-12.7q.9-1.3 1.8 0L6-.5z" fill="#eba400"/>' +
        '<path d="M0-12.9h0" stroke="#d0312d" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M-5.2 0H5.2" stroke="#fff" stroke-width="4.4" stroke-linecap="round"/></g>',
    ),
  };

  var athensDay = null;
  try {
    athensDay = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Athens',
      month: 'numeric',
      day: 'numeric',
    });
  } catch {
    // No time zones in this browser: the usual logo all year.
  }

  /** "christmas", "new-year" or null, by the date in Athens. */
  function season() {
    if (!athensDay) return null;
    // en-US formats it as month/day: 12/31 is 1231, 1/6 is 106.
    var parts = athensDay.format(Date.now()).split('/');
    var day = Number(parts[0]) * 100 + Number(parts[1]);
    if (day >= 1215 && day <= 1230) return 'christmas';
    if (day === 1231 || day <= 106) return 'new-year';
    return null;
  }

  function applySeason() {
    var now = season();
    if (root.getAttribute('data-season') !== now) {
      if (now) root.setAttribute('data-season', now);
      else root.removeAttribute('data-season');
    }
    var link = document.querySelector('link[rel="icon"][type="image/svg+xml"]');
    var icon = now ? SEASON_ICONS[now] : ICON;
    if (link && link.getAttribute('href') !== icon) link.setAttribute('href', icon);
  }

  function apply() {
    var chosen = choice();
    var dark =
      chosen === 'dark' || (chosen === 'auto' && (Boolean(media && media.matches) || sunIsDown()));
    var theme = dark ? 'dark' : 'light';
    if (root.getAttribute('data-theme') !== theme) root.setAttribute('data-theme', theme);
    if (root.getAttribute('data-theme-choice') !== chosen) {
      root.setAttribute('data-theme-choice', chosen);
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#151d19' : '#ffffff');
    applySeason();
  }

  window.pharmacyTheme = {
    set: function (next) {
      unsaved = next;
      try {
        if (next === 'dark' || next === 'auto') localStorage.setItem(KEY, next);
        else localStorage.removeItem(KEY);
      } catch {
        // Not remembered: kept for this page only.
      }
      apply();
    },
  };

  apply();
  setInterval(apply, 60000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') apply();
  });
  // Another tab changed the choice.
  window.addEventListener('storage', function (event) {
    if (event.key === KEY) apply();
  });
  if (media && media.addEventListener) media.addEventListener('change', apply);
})();
