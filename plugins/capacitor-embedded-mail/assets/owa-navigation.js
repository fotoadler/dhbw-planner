// The replacement is limited to the authenticated Ravensburg OWA navigation.
// The original controls remain the source of navigation and account state.
(() => {
  const hosts = ['webmail1.dhbw-ravensburg.de', 'webmail.dhbw-ravensburg.de'];
  if (window !== window.top || location.protocol !== 'https:' || location.port
      || !hosts.includes(location.hostname) || !/^\/owa(?:\/|$)/i.test(location.pathname)) return;

  if (/^\/owa\/auth(?:\/|$)/i.test(location.pathname)) {
    const style = document.createElement('style');
    // The dark-mode filter turns this same white backing into #131313.
    style.textContent = 'html, body { background: #fff !important }';
    if (document.documentElement) document.documentElement.append(style);
    else document.addEventListener('DOMContentLoaded', () => document.documentElement.append(style), {once: true});
    return;
  }

  const bridge = window.webkit?.messageHandlers?.plannerOwaNavigation ?? window.PlannerOwaNavigation;
  if (!bridge) return;
  const names = new Map([
    ['e-mail', 'inbox'], ['mail', 'inbox'], ['postfach', 'inbox'],
    ['kalender', 'calendar'], ['calendar', 'calendar'],
    ['personen', 'people'], ['person', 'people'], ['people', 'people'],
    ['kontakte', 'people'], ['contacts', 'people'],
  ]);
  const classicPaths = { inbox: 'mail', calendar: 'calendar', people: 'people' };
  const marker = 'data-dhbw-owa-navigation';
  const backdropMarker = 'data-dhbw-owa-navigation-background';
  const paneMarker = 'data-dhbw-owa-viewport-pane';
  const scrollMarker = 'data-dhbw-owa-scroll-lane';
  const style = document.createElement('style');
  style.textContent = `
    [${marker}] { visibility: hidden !important; pointer-events: none !important }
    [${backdropMarker}] { visibility: hidden !important; pointer-events: none !important }
    [${paneMarker}] { bottom: 0 !important }
    [${scrollMarker}] {
      padding-bottom: calc(var(--dhbw-owa-original-padding, 0px) + var(--dhbw-owa-bottom-overlay, 0px)) !important;
      scroll-padding-bottom: var(--dhbw-owa-bottom-overlay, 0px);
    }
  `;
  let group;
  let selected = 'inbox';
  let published;
  let frame = 0;
  let previousLanding;
  let pendingSection;
  let pendingTimeout;

  function landingSection() {
    const path = /^#path=\/(mail|calendar|people)\/?$/i.exec(location.hash.replace(/%2f/gi, '/'))?.[1].toLowerCase();
    return path === 'mail' ? 'inbox' : path;
  }

  function clearSectionChange() {
    clearTimeout(pendingTimeout);
    pendingSection = undefined;
  }

  function holdSectionChange(destination) {
    if (pendingSection === destination) return;
    clearSectionChange();
    pendingSection = destination;
    // Classic OWA can remove its footer until the new section has rendered.
    pendingTimeout = setTimeout(() => {
      clearSectionChange();
      schedule();
    }, 8000);
  }

  function publish(destination) {
    const message = destination ? destination + (group?.scrollLane ? ':edge' : '') : '';
    if (message === published) return;
    published = message;
    bridge.postMessage(message);
  }

  function label(value) {
    return names.get(value?.trim().toLowerCase());
  }

  function scanNavigation(roots) {
    const candidates = new Map();
    const add = (element, key) => {
      if (!element || !key) return;
      const { width, height, top, bottom } = element.getBoundingClientRect();
      if (!width || !height || top < innerHeight - 125 || bottom > innerHeight + 2
          || getComputedStyle(element).visibility !== 'visible') return;
      if (!candidates.has(element)) candidates.set(element, key);
    };
    const addLabel = item => add(item, label(item.getAttribute('aria-label')) ?? label(item.getAttribute('title')));
    for (const root of roots) {
      addLabel(root);
      for (const item of root.querySelectorAll('[aria-label],[title]')) addLabel(item);
      const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (nodes.nextNode()) add(nodes.currentNode.parentElement, label(nodes.currentNode.nodeValue));
    }

    const groups = new Map();
    for (const [element, key] of candidates) {
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const box = parent.getBoundingClientRect();
        if (box.height > 84 || box.top < innerHeight - 100) break;
        if (box.height < 30 || box.width < innerWidth * 0.65 || box.bottom < innerHeight - 65) continue;
        let branch = element;
        while (branch.parentElement !== parent) branch = branch.parentElement;
        const controls = groups.get(parent) ?? new Map();
        controls.set(key, {element, branch});
        groups.set(parent, controls);
      }
    }
    for (const [bar, controls] of groups) {
      if (controls.size !== 3) continue;
      const branches = new Set([...controls.values()].map(control => control.branch));
      // Require exactly the three entries in the same horizontal bar, without
      // hiding unrelated actions or any part of a message.
      if (branches.size !== 3 || [...bar.children].some(child =>
        !branches.has(child) && child.getBoundingClientRect().height > 0)) continue;
      const positions = [...controls.values()].map(({branch}) => branch.getBoundingClientRect());
      if (Math.max(...positions.map(box => box.top)) - Math.min(...positions.map(box => box.top)) > 8) continue;
      const structure = [bar, bar.parentElement].some(node =>
        ['absolute', 'fixed', 'sticky'].includes(getComputedStyle(node).position)
        || node.matches('nav,[role="navigation"],[role="tablist"]'));
      const bounds = bar.getBoundingClientRect();
      if (!structure && bounds.bottom < innerHeight - 4) continue;
      const parent = bar.parentElement;
      const shell = parent.getBoundingClientRect();
      const backdrop = Math.abs(shell.height - bounds.height) <= 2 && Math.abs(shell.width - bounds.width) <= 2
        && [...parent.children].every(child => child === bar || child.getBoundingClientRect().height <= 2) ? parent : null;
      const footer = backdrop ?? bar;
      const footerBounds = footer.getBoundingClientRect();
      // Classic Outlook reserves its footer in the bottom offset of the adjacent content pane.
      const pane = [...footer.parentElement.children].find(sibling => {
        if (sibling === footer || getComputedStyle(sibling).position !== 'absolute') return false;
        const content = sibling.getBoundingClientRect();
        return content.height > 40 && Math.abs(content.bottom - footerBounds.top) <= 2
          && Math.abs(content.width - footerBounds.width) <= 2 && Math.abs(content.left - footerBounds.left) <= 2;
      });
      return {bar, controls, backdrop, pane};
    }
  }

  function findGroup() {
    // The classic Outlook footer has a stable control class. Searching it first
    // keeps inbox rows and message text out of the usual discovery path.
    return scanNavigation(document.querySelectorAll('.o365button')) ?? scanNavigation([document.body]);
  }

  function isDisplayed(bar) {
    const box = bar.getBoundingClientRect();
    if (!box.height || box.bottom < innerHeight - 70 || box.top > innerHeight) return false;
    for (let parent = bar.parentElement; parent; parent = parent.parentElement) {
      if (parent.hidden || parent.getAttribute('aria-hidden') === 'true'
          || (!parent.hasAttribute(backdropMarker) && getComputedStyle(parent).visibility !== 'visible')) return false;
    }
    return true;
  }

  function selection(controls) {
    for (const [key, {element, branch}] of controls) {
      const active = '[aria-selected="true"],[aria-pressed="true"],[aria-current]:not([aria-current="false"]),.ms-fcl-tp';
      if (element.matches(active) || branch.matches(active) || branch.querySelector(active)
          || [...branch.classList].some(name => /(?:^|[-_])(?:selected|active)$/i.test(name))) return key;
    }
    const route = location.hash.replace(/%2f/gi, '/');
    if (/\/calendar\b/i.test(route)) return 'calendar';
    if (/\/people\b/i.test(route)) return 'people';
    if (/\/mail\b/i.test(route)) return 'inbox';
    return selected;
  }

  function setScrollLane(lane) {
    if (group.scrollLane === lane) return;
    group.scrollLane?.removeAttribute(scrollMarker);
    group.scrollLane?.style.removeProperty('--dhbw-owa-original-padding');
    if (lane) {
      lane.style.setProperty('--dhbw-owa-original-padding', getComputedStyle(lane).paddingBottom);
      lane.setAttribute(scrollMarker, '');
    }
    group.scrollLane = lane;
  }

  const editor = 'input:not([type="hidden"]),textarea,select,[contenteditable]:not([contenteditable="false"])';
  const bottomAction = 'button,a[href],summary,iframe,[role="button"],[role="menuitem"],[tabindex]:not([tabindex="-1"]),' + editor;

  function isVisible(element) {
    const {width, height} = element.getBoundingClientRect();
    return width > 0 && height > 0 && getComputedStyle(element).visibility === 'visible';
  }

  function hasVisibleEditorOrDialog() {
    return [...document.querySelectorAll('dialog[open],[role="dialog"],[aria-modal="true"],' + editor)].some(isVisible);
  }

  function hasBottomActions(lane) {
    const overlay = parseFloat(document.documentElement.style.getPropertyValue('--dhbw-owa-bottom-overlay')) || 0;
    const bottomZone = innerHeight - Math.max(120, overlay);
    const anchored = new Map();
    for (const element of document.querySelectorAll(bottomAction)) {
      if (group.bar.contains(element) || group.backdrop?.contains(element)) continue;
      if (!lane.contains(element)) {
        const {bottom, top} = element.getBoundingClientRect();
        if (bottom > bottomZone && top < innerHeight && isVisible(element)) return true;
        continue;
      }
      // A fixed or bottom-sticky control needs a safe viewport even before it
      // scrolls into the bottom zone. Ordinary list scrolling can then skip this scan.
      for (let node = element; node && node !== lane; node = node.parentElement) {
        if (!anchored.has(node)) {
          const style = getComputedStyle(node);
          anchored.set(node, style.position === 'fixed' || (style.position === 'sticky' && style.bottom !== 'auto'));
        }
        if (anchored.get(node) && isVisible(element)) return true;
      }
    }
    return false;
  }

  function inboxScrollLane(pane) {
    if (selected !== 'inbox' || !/^#path=\/mail\/?$/i.test(location.hash)
        || document.activeElement?.matches(editor)
        || [...document.querySelectorAll('dialog[open],[role="dialog"],[aria-modal="true"]')].some(isVisible)
        || [...pane.querySelectorAll('textarea,[contenteditable]:not([contenteditable="false"])')].some(isVisible)) {
      return undefined;
    }
    const bounds = pane.getBoundingClientRect();
    return [...pane.querySelectorAll('.scrollContainer')].find(element => {
      const rect = element.getBoundingClientRect();
      return rect.width >= bounds.width * 0.8 && Math.abs(rect.bottom - bounds.bottom) <= 2
        && ['auto', 'scroll'].includes(getComputedStyle(element).overflowY);
    });
  }

  function updatePane() {
    const pane = group?.pane;
    if (!pane) return;
    const lane = inboxScrollLane(pane);
    group.inboxLane = lane;
    setScrollLane(lane && !hasBottomActions(lane) ? lane : undefined);
    if (!pane.hasAttribute(paneMarker)) pane.setAttribute(paneMarker, '');
  }

  function update() {
    frame = 0;
    if (!document.body) return;
    const landing = landingSection();
    if (landing && previousLanding && previousLanding !== landing && published) holdSectionChange(landing);
    previousLanding = landing;
    if (pendingSection && pendingSection !== landing) clearSectionChange();
    if (group && (!isDisplayed(group.bar) || (group.pane && !group.pane.isConnected)
        || [...group.controls.values()].some(({element}) => !element.isConnected))) {
      group.bar.removeAttribute(marker);
      group.backdrop?.removeAttribute(backdropMarker);
      group.pane?.removeAttribute(paneMarker);
      setScrollLane(undefined);
      group = undefined;
    }
    if (!group) {
      group = findGroup();
      if (group) {
        if (!style.isConnected) document.documentElement.append(style);
        group.bar.setAttribute(marker, '');
        group.backdrop?.setAttribute(backdropMarker, '');
      }
    }
    if (!group && pendingSection && hasVisibleEditorOrDialog()) clearSectionChange();
    if (group || pendingSection) selected = pendingSection ?? selection(group.controls);
    updatePane();
    publish(group || pendingSection ? selected : null);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  window.dhbwOwaNavigation = {
    setBottomOverlay(height) {
      if (Number.isFinite(height) && height >= 0) {
        document.documentElement.style.setProperty('--dhbw-owa-bottom-overlay', `${height}px`);
      }
    },
    select(destination) {
      if (!Object.prototype.hasOwnProperty.call(classicPaths, destination)) return;
      const control = group?.controls.get(destination);
      const displayed = control && isDisplayed(group.bar);
      const action = displayed ? control.element.closest('button,a,[role="button"],[role="tab"]') : undefined;
      const landing = landingSection();
      const loading = pendingSection && pendingSection === landing;
      if (!displayed && (!loading || hasVisibleEditorOrDialog())) return;
      // Ravensburg's classic Outlook navigation ignores synthetic clicks.
      // Use the same in-page destinations that its three buttons open.
      if (loading || (action?.classList.contains('o365button') && /^#path=\/(?:mail|calendar|people)(?:[\/&]|$)/i.test(location.hash))) {
        if (destination === landing) return;
        holdSectionChange(destination);
        location.hash = `path=/${classicPaths[destination]}`;
      } else {
        (action && control.branch.contains(action) ? action : control.branch).click();
      }
      selected = destination;
      updatePane();
      publish(destination);
      schedule();
    },
  };

  new MutationObserver(schedule).observe(document, {
    childList: true, subtree: true, characterData: true, attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'open', 'inert', 'role', 'aria-hidden', 'aria-modal', 'aria-current',
      'aria-selected', 'aria-pressed', 'contenteditable'],
  });
  addEventListener('resize', schedule);
  addEventListener('hashchange', schedule);
  addEventListener('pageshow', schedule);
  addEventListener('focusin', schedule);
  addEventListener('focusout', schedule);
  document.addEventListener('scroll', event => {
    if (event.target !== group?.inboxLane) schedule();
  }, {capture: true, passive: true});
  schedule();
})();
