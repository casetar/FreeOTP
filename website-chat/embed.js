(() => {
  const script = document.currentScript;
  const site = script.dataset.lucySite;
  if (!/^[a-f0-9]{32}$/.test(site || '')) return;
  const asset = new URL('./widget.js', script.src);
  const assetPath = '/gh/casetar/FreeOTP@main/website-chat/widget.js';
  const revisionUrl = 'https://api.github.com/repos/casetar/FreeOTP/git/ref/heads/main';
  const cacheKey = 'freeotp-chat-widget-revision-v1';
  const revisionPattern = /^[a-f0-9]{40}$/;
  const refreshMs = 5 * 60 * 1000;

  async function loadWidget() {
    if (asset.origin !== 'https://cdn.jsdelivr.net' || asset.pathname !== assetPath) {
      return import(asset.href);
    }

    let cached;
    try { cached = JSON.parse(localStorage.getItem(cacheKey)); } catch {}
    const previous = revisionPattern.test(cached?.revision || '') ? cached.revision : null;
    const age = Date.now() - cached?.checkedAt;
    let latest = previous;
    if (!(age >= 0 && age < refreshMs)) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      try {
        const response = await fetch(revisionUrl, {
          cache: 'no-store', credentials: 'omit', signal: controller.signal,
        });
        if (response.ok) {
          const data = await response.json();
          if (revisionPattern.test(data?.object?.sha || '')) latest = data.object.sha;
        }
      } catch {
        // A temporary GitHub outage can still use the cached revision.
      } finally {
        clearTimeout(timeout);
      }
    }

    for (const revision of new Set([latest, previous, null])) {
      const candidate = new URL(asset.href);
      if (revision) candidate.pathname = assetPath.replace('@main/', '@' + revision + '/');
      try {
        await import(candidate.href);
        if (!(age >= 0 && age < refreshMs) || revision !== previous) {
          try {
            localStorage.setItem(cacheKey, JSON.stringify({ revision, checkedAt: Date.now() }));
          } catch {}
        }
        return;
      } catch (error) {
        if (!revision) throw error;
      }
    }
  }

  loadWidget().then(() => {
    if (document.querySelector(`lucy-website-chat[site="${site}"]`)) return;
    const widget = document.createElement('lucy-website-chat');
    widget.setAttribute('site', site);
    if (script.dataset.lucyApi) widget.setAttribute('api', script.dataset.lucyApi);
    if (script.dataset.lucyLogo) widget.setAttribute('logo', script.dataset.lucyLogo);
    if (script.dataset.lucySiteName) widget.setAttribute('site-name', script.dataset.lucySiteName);
    if (script.dataset.lucyPeers) widget.setAttribute('peers', script.dataset.lucyPeers);
    widget.setAttribute('attachments', '');
    if (script.lang) widget.lang = script.lang;
    const mount = () => document.body.append(widget);
    if (document.body) mount();
    else document.addEventListener('DOMContentLoaded', mount, { once: true });
  }).catch(error => console.error('Lucy widget could not load', error));
})();
