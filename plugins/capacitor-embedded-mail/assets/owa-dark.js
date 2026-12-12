// Both native WebViews run this script before the first paint of Ravensburg OWA.
// Transform the full document so Outlook's dynamically rendered views, inline
// colors and styles in message bodies also work with the app's dark appearance.
(() => {
  const hosts = ['webmail1.dhbw-ravensburg.de', 'webmail.dhbw-ravensburg.de'];
  const isOwa = (url) => url.protocol === 'https:' && !url.port && hosts.includes(url.hostname);
  let topIsOwa;
  try {
    topIsOwa = isOwa(window.top.location);
  } catch {
    // Leave any cross-origin frame to the top document's visual filter.
    return;
  }
  const inheritsOwaOrigin = location.href === 'about:blank' || location.href === 'about:srcdoc';
  if (!topIsOwa || (!isOwa(location) && !inheritsOwaOrigin)) return;

  const style = document.createElement('style');
  style.textContent = `
    ${window === window.top ? `
      :root {
        color-scheme: only light !important;
        background-color: white;
      }
      /* Modal dialogs and popovers paint above the document's filter. */
      :root, :is(dialog:modal, :popover-open) {
        filter: invert(1) hue-rotate(180deg) contrast(.85) !important;
      }
    ` : ''}
    img, video, canvas, input[type="image"], svg image {
      filter: contrast(1.17647) hue-rotate(180deg) invert(1) !important;
    }
    /* Exchange's sign-in gradient is a background image, not part of the logo. */
    body.signInBg { background-image: none !important; }
    body.signInBg input::placeholder { color: #595959 !important; opacity: 1; }
  `;

  const observer = new MutationObserver(mount);
  let observedRoot = undefined;
  function mount() {
    const root = document.documentElement;
    if (root !== observedRoot) {
      // document.write can replace an iframe's root after the initial navigation.
      observedRoot = root;
      observer.disconnect();
      observer.observe(document, { childList: true });
      if (root) observer.observe(root, { childList: true });
    }
    if (root && !style.isConnected) root.append(style);
  }
  mount();
})();
