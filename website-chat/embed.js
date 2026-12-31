(() => {
  const script = document.currentScript;
  const site = script.dataset.lucySite;
  if (!/^[a-f0-9]{32}$/.test(site || '')) return;
  const asset = new URL('./widget.js', script.src);
  import(asset.href).then(() => {
    if (document.querySelector(`lucy-website-chat[site="${site}"]`)) return;
    const widget = document.createElement('lucy-website-chat');
    widget.setAttribute('site', site);
    if (script.dataset.lucyApi) widget.setAttribute('api', script.dataset.lucyApi);
    widget.setAttribute('attachments', '');
    if (script.lang) widget.lang = script.lang;
    const mount = () => document.body.append(widget);
    if (document.body) mount();
    else document.addEventListener('DOMContentLoaded', mount, { once: true });
  }).catch(error => console.error('Lucy widget could not load', error));
})();
