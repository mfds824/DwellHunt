/* Adds a Cloudflare human check to the enquiry form, the video viewing request form and the "Report this listing" form, and sends them to the DwellHunt Production Worker. */
(() => {
  'use strict';
  const config = window.DWELLHUNT_VIEWING || {};
  const originalFetch = window.fetch.bind(window);
  let loader;
  /** Forms read dhCheck to tell the buyer that the security check, not their enquiry, was the problem. */
  const failed = (dhCheck, message) => Object.assign(new Error(message), { dhCheck });

  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (!loader) loader = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error('Verification unavailable.'));
      script.onerror = () => { loader = null; script.remove(); reject(new Error('Verification could not load.')); };
      document.head.append(script);
    });
    return loader;
  }

  /** A small house at dusk: its windows light up one by one while the check runs (homepage.css). */
  const HOUSE = '<svg viewBox="0 0 120 84" width="120" height="84" aria-hidden="true" focusable="false">'
    + '<path class="line" d="M6 78h108M22 78V40M98 78V40M14 44 60 10l46 34M54 78V58h12v20"/>'
    + [[32, 48], [76, 48], [54, 32]].map(([x, y]) => `<rect class="lit" x="${x}" y="${y}" width="12" height="14" rx="1.5"/>`).join('') + '</svg>';

  function verifyLead(kind = LEAD) {
    if (!config.turnstileSiteKey) return Promise.reject(new Error('Lead submission is awaiting staging verification setup.'));
    return new Promise((resolve, reject) => {
      const dialog = document.createElement('dialog');
      dialog.className = 'dh-lead-verification';
      dialog.setAttribute('aria-labelledby', 'dh-lead-verification-title');
      const heading = document.createElement('h2');
      heading.id = 'dh-lead-verification-title';
      heading.textContent = kind.title;
      const message = document.createElement('p');
      message.textContent = kind.message;
      message.setAttribute('role', 'status');
      const house = document.createElement('div');
      house.className = 'dh-lv-house';
      house.innerHTML = HOUSE;
      const widgetHost = document.createElement('div');
      widgetHost.className = 'dh-lv-box';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = 'Cancel';
      dialog.append(house, heading, message, widgetHost, cancel);
      let widget;
      let settled = false;
      let timer;
      const finish = (error, token) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (widget !== undefined && window.turnstile) window.turnstile.remove(widget);
        dialog.close();
        dialog.remove();
        if (error) reject(error); else resolve(token);
      };
      cancel.addEventListener('click', () => finish(failed('cancelled', 'Verification was cancelled.')));
      dialog.addEventListener('cancel', event => { event.preventDefault(); finish(failed('cancelled', 'Verification was cancelled.')); });
      document.body.append(dialog);
      dialog.showModal();
      timer = setTimeout(() => finish(failed('human', 'Verification timed out.')), 120_000);
      loadTurnstile().then(api => {
        if (settled) return;
        widget = api.render(widgetHost, {
          sitekey: config.turnstileSiteKey,
          action: kind.action,
          theme: 'light',
          // The Cloudflare box stays hidden unless it needs a tap from the buyer. The check itself always runs.
          appearance: 'interaction-only',
          'before-interactive-callback': () => { heading.textContent = 'One quick tap'; message.textContent = 'Please tick the box below to send it.'; },
          callback: token => finish(null, token),
          'error-callback': () => finish(failed('human', 'Verification failed. Please retry.')),
          'expired-callback': () => { message.textContent = 'Verification expired. Please close and retry your enquiry.'; }
        });
      }).catch(error => finish(failed('human', error.message)));
    });
  }

  const SHORT = 'A quick safety check first. Please keep this page open.';
  const LEAD = { action: 'lead', title: 'Sending your enquiry', message: SHORT };
  const REPORT = { action: 'listing_report', title: 'Sending your report', message: SHORT };
  const VIEWING = { action: 'viewing_request', title: 'Sending your request', message: SHORT };
  const allowed = (value, path) => {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.hostname !== 'dwellhunt-viewing-api-production.countdracula-11537.workers.dev' ||
          url.pathname !== path || url.search || url.hash || url.username || url.password) return null;
      return url.href;
    } catch { return null; }
  };
  const target = allowed(config.leadUrl, '/api/dwellhunt/leads');
  const reportTarget = allowed(config.listingReportUrl, '/api/dwellhunt/listing-report');
  const viewingTarget = allowed(config.viewingRequestUrl, '/api/dwellhunt/viewing-requests');

  window.fetch = async (input, init = {}) => {
    const requested = input instanceof Request ? input.url : String(input);
    const kind = target && requested === target ? LEAD : reportTarget && requested === reportTarget ? REPORT : viewingTarget && requested === viewingTarget ? VIEWING : null;
    if (!kind) return originalFetch(input, init);
    if (typeof init.body !== 'string') throw new Error('Invalid request. Please retry.');
    const payload = JSON.parse(init.body);
    const token = await verifyLead(kind);
    return originalFetch(requested, {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ ...payload, turnstile_token: token })
    });
  };
})();
