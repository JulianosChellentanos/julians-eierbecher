// formsam — Mobile App-Shell: Tabs statt Endlos-Scroll, Swipe, Bottom-Bar,
// Vollbild-3D, Toasts, Haptik, animierte Preise. Greift nur auf kleinen Screens.
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

export const IS_MOBILE = window.matchMedia('(max-width: 980px)').matches;

const TABS = [
  ['form', '01', 'Form'],
  ['muster', '02', 'Oberfläche'], // Kundenbegriff wie Startseite, Hero-Kapsel und Abschnittstitel; data-tab/Schlüssel bleiben „muster“
  ['gravur', '03', 'Gravur'],
  ['farbe', '04', 'Farbe'],
  ['extras', '05', 'Extras'],
];
let activeTab = 'form';
let tabOrder = TABS.map((t) => t[0]);
let currentProduct = 'vase';

/** Sanfte Vibration auf unterstützten Geräten (Android) */
export function buzz(ms = 8) {
  try { navigator.vibrate?.(ms); } catch { /* egal */ }
}

/** Toast unten (App-Feedback) */
let toastTimer = null;
export function showToast(msg, ms = 2200) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/** Warenkorb-Icon hüpfen lassen */
export function bumpCart() {
  const b = $('#cart-btn');
  if (!b) return;
  b.classList.remove('bump');
  void b.offsetWidth; // Reflow → Animation neu starten
  b.classList.add('bump');
}

/** Zahl in einem Element weich hochzählen (Preis-Animation) */
const moneyState = new WeakMap();
export function animateMoney(el, target, fmt) {
  if (!el) return;
  const from = moneyState.get(el) ?? target;
  moneyState.set(el, target);
  if (Math.abs(from - target) < 0.005 || !el.textContent) { el.textContent = fmt(target); return; }
  const t0 = performance.now(), dur = 380;
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3); // ease-out
    el.textContent = fmt(from + (target - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function setMobilePrice(text, sub) {
  const p = $('#mb-price');
  if (p && text !== undefined) p.textContent = text;
  const s = $('#mb-sub');
  if (s && sub !== undefined) s.textContent = sub;
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
function renderTabs() {
  const bar = $('#mtabs');
  // aria-pressed: der gewählte Bereich ist auch für Screenreader erkennbar (nicht nur über die Klasse active)
  bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Bereiche des Konfigurators');
  bar.innerHTML = TABS.filter(([k]) => tabOrder.includes(k)).map(([k, icon, label]) => `
    <button class="mtab ${k === activeTab ? 'active' : ''}" data-tab="${k}" aria-pressed="${k === activeTab}">
      <span class="mtab-ic" aria-hidden="true">${icon}</span><span>${label}</span></button>`).join('');
  bar.querySelectorAll('.mtab[data-tab]').forEach((b) => b.addEventListener('click', () => {
    buzz();
    activateTab(b.dataset.tab, undefined, true);
  }));
}

/** Bereich wählen. opts.springen = false: ohne den eigenen Sprung zum Panel-Anfang (ss-handy-konfigurator.js „Weiter: …“ setzt selbst EIN Ziel) */
export function activateTab(key, dir, byUser = false, { springen = true } = {}) {
  if (!tabOrder.includes(key)) key = tabOrder[0];
  const prevIdx = tabOrder.indexOf(activeTab);
  const nextIdx = tabOrder.indexOf(key);
  const direction = dir || (nextIdx >= prevIdx ? 'right' : 'left');
  activeTab = key;
  $$('.panel .ctrl').forEach((sec) => {
    const on = sec.dataset.tab === key;
    sec.classList.toggle('active', on);
    sec.classList.remove('from-left', 'from-right');
    if (on) sec.classList.add(direction === 'right' ? 'from-right' : 'from-left');
  });
  $$('.mtab[data-tab]').forEach((b) => { const on = b.dataset.tab === key; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  // Produkt-Umschalter gehört zur Form — mobil nur dort zeigen, und nur, wenn er überhaupt Produkte enthält (bei nur
  // einem bestellbaren Produkt bleibt er leer und versteckt, siehe renderProductTabs in app.js / produkte.js);
  // der Vasen-Hinweis gehört überall nur zum Form-Tab
  if (IS_MOBILE) { const pt = $('#product-tabs'); if (pt) pt.hidden = key !== 'form' || !pt.childElementCount; }
  const vn = $('#vase-note'); if (vn) vn.hidden = key !== 'form' || currentProduct !== 'vase';
  // Mobile: Inhalt des neuen Tabs direkt unter die Tab-Leiste holen (falls tief gescrollt)
  const tabs = $('#mtabs');
  const panel = $('.panel');
  if (IS_MOBILE && tabs && panel && springen) {
    const stuckBottom = tabs.getBoundingClientRect().bottom;
    const panelTop = panel.getBoundingClientRect().top;
    if (panelTop < stuckBottom - 4) {
      window.scrollBy({ top: panelTop - stuckBottom - 6, behavior: 'smooth' });
    }
  }
  // Aktiven Tab in die Mitte scrollen (falls Tab-Leiste überläuft)
  // Aktiven Tab in der Leiste zentrieren — nur bei echter Nutzeraktion (sonst springt die Seite beim Laden)
  if (byUser && IS_MOBILE) $(`.mtab[data-tab="${key}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
}

/** Extras-Tab (Untersetzer) nur beim Eierbecher — das Produkt ist vorerst deaktiviert (produkte.js), der Tab bleibt für die
 *  Reaktivierung erhalten; Tabs gibt es auf Desktop UND Mobile */
export function updateMobileTabs(product) {
  tabOrder = TABS.map((t) => t[0]).filter((k) => k !== 'extras' || product === 'eierbecher');
  currentProduct = product;
  renderTabs();
  if (!tabOrder.includes(activeTab)) activateTab(tabOrder[0]);
  else activateTab(activeTab);
}

// ---------------------------------------------------------------------------
// Swipe zwischen Tabs (nicht auf Reglern/Scroll-Reihen)
// ---------------------------------------------------------------------------
function initSwipe() {
  const panel = $('.panel');
  let sx = 0, sy = 0, ok = false;
  panel.addEventListener('touchstart', (e) => {
    const t = e.target;
    ok = !t.closest('input, .seg, .preset-row, .swatch-grid, .font-row, #profile-svg, .flow-block, .mtabs');
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  }, { passive: true });
  panel.addEventListener('touchend', (e) => {
    if (!ok) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 64 && Math.abs(dy) < 48) {
      const i = tabOrder.indexOf(activeTab);
      const next = dx < 0 ? tabOrder[i + 1] : tabOrder[i - 1];
      if (next) { buzz(); activateTab(next, dx < 0 ? 'right' : 'left', true); }
    }
  }, { passive: true });
}

// ---------------------------------------------------------------------------
// Bottom-Bar (sichtbar, solange der Konfigurator im Bild ist)
// ---------------------------------------------------------------------------
function initBottomBar() {
  const bar = $('#mobile-bar');
  bar.hidden = false; // Sichtbarkeit steuert die CSS-Klasse .show (Slide-In)
  // Erst einblenden, wenn die 3D-Bühne wirklich im oberen Bereich des Screens ist
  const io = new IntersectionObserver(([en]) => {
    const on = en.isIntersecting;
    bar.classList.toggle('show', on);
    document.body.classList.toggle('has-mbar', on);
  }, { threshold: 0.2, rootMargin: '0px 0px -35% 0px' });
  io.observe($('.stage'));
  // Angedockte Bühne: sobald der Sentinel (oberer Rand des Konfigurator-Rahmens) 48 px über dem Viewport liegt, ist die Bühne
  // sicher „festgeklebt“ → body.konf-stuck senkt --stage-h (CSS), Bühne + Tab-Leiste gleiten synchron, das Panel gewinnt Platz.
  // Beim Zurückscrollen wächst sie wieder. Der Sentinel ist absolut positioniert, also kein Grid-Eintrag (kein Layout-Versatz).
  // Bewusst ein Scroll-Listener statt IntersectionObserver: bei Sprüngen (CTA „Eigene Form gestalten“, Design-Karten,
  // Tab-Wechsel) überspringt der 1-px-Sentinel den Viewport, und ein Observer meldet dann keinen Wechsel.
  const grid = $('.config-grid');
  const sentinel = document.createElement('div');
  sentinel.className = 'stage-sentinel';
  sentinel.setAttribute('aria-hidden', 'true');
  grid.prepend(sentinel);
  // Hysterese: schrumpfen ab 48 px, wieder wachsen erst oberhalb von 20 px — so flackert die Bühne beim langsamen
  // Zurückscrollen um die Schwelle nicht. Ein Tab-Wechsel (activateTab holt den Panel-Anfang unter die Tab-Leiste) landet
  // im kompakten Zustand ≈ 100 px hinter dem Sentinel und bleibt damit kompakt; im vollen Zustand ≈ 14 px → bleibt voll.
  let stuckTick = false;
  const syncStuck = () => {
    stuckTick = false;
    const bottom = sentinel.getBoundingClientRect().bottom;
    const was = document.body.classList.contains('konf-stuck');
    const stuck = bottom < -48 ? true : bottom > -20 ? false : was;
    if (was === stuck) return;
    document.body.classList.toggle('konf-stuck', stuck);
    // Renderer folgt der Höhen-Transition per ResizeObserver (app.js); am Ende einmal explizit nachziehen
    setTimeout(() => window.dispatchEvent(new Event('resize')), 420);
  };
  const askStuck = () => { if (!stuckTick) { stuckTick = true; requestAnimationFrame(syncStuck); } };
  window.addEventListener('scroll', askStuck, { passive: true });
  window.addEventListener('resize', askStuck);
  new ResizeObserver(askStuck).observe(document.body); // Layout-Verschiebungen ohne Scroll-Ereignis (z. B. nachgeladene Abschnitte oberhalb)
  askStuck();
  $('#mb-cart').addEventListener('click', () => { buzz(14); $('#btn-order').click(); });
  $('#mb-download').addEventListener('click', () => { buzz(); $('#btn-download').click(); });
}

// ---------------------------------------------------------------------------
// Vollbild-3D
// ---------------------------------------------------------------------------
// Wie früher die Sheets der alten Handy-Seite: ein eigener History-Eintrag je Öffnung — Android-Zurück und Escape schließen das Vollbild, statt die
// Seite zu verlassen; ✕ nimmt den eigenen Eintrag wieder weg (history.back), damit kein toter Eintrag bleibt.
function initFullscreen() {
  const btn = $('#btn-fullscreen');
  const stage = $('.stage');
  let eintrag = false; // steht unser Eintrag ({ mFull }) gerade oben in der History?
  const voll = () => stage.classList.contains('stage-full');
  const setze = (on) => {
    stage.classList.toggle('stage-full', on);
    btn.textContent = on ? '✕' : '⤢';
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Vollbild schließen' : '3D-Vorschau im Vollbild');
    document.body.classList.toggle('no-scroll', on);
    window.dispatchEvent(new Event('resize'));
  };
  const schliessen = () => {
    if (!voll()) return;
    if (eintrag && history.state && history.state.mFull) history.back(); // popstate schließt
    else { eintrag = false; setze(false); }
  };
  btn.addEventListener('click', () => {
    buzz();
    if (voll()) { schliessen(); return; }
    setze(true);
    try { history.pushState({ ...(history.state || {}), mFull: 1 }, ''); eintrag = true; } catch { eintrag = false; }
  });
  window.addEventListener('popstate', () => { if (voll()) { eintrag = false; setze(false); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && voll()) { e.preventDefault(); schliessen(); } });
}

// ---------------------------------------------------------------------------
export function initMobileShell({ product }) {
  if (!IS_MOBILE) return;
  document.body.classList.add('is-mobile');
  // Tab-Leiste aus dem Panel heraus direkt unter die Bühne hängen — so kleben
  // Bühne + Tabs gemeinsam (sticky im hohen Grid-Container statt im kurzen Panel)
  const grid = $('.config-grid');
  grid.insertBefore($('#mtabs'), $('.panel'));
  updateMobileTabs(product);
  initSwipe();
  initBottomBar();
  initFullscreen();
  // 🎲 als Floating-Button in der Bühne (unter dem Vollbild-Button)
  const dice = document.createElement('button');
  dice.className = 'stage-dice-btn';
  dice.textContent = '↝';
  dice.title = 'Überrasch mich';
  dice.setAttribute('aria-label', 'Zufälliges Design');
  dice.addEventListener('click', () => { buzz(12); $('#btn-random').click(); });
  $('.stage').appendChild(dice);
  // Hinweis „Sonderwunsch? … individuelles Angebot“ steht am Desktop unter dem Kaufknopf (Preisbereich, hier ausgeblendet) → ans Panel-Ende
  const angebot = $('.panel-cta .angebot-zeile');
  if (angebot) { angebot.classList.add('m-angebot'); $('.panel').appendChild(angebot); }
  // „Zurücksetzen“ wohnt am Desktop und Tablet im Panel-Kopf (Werkzeugzeile mit Inspiration und Design-Code). Am Handy (bis 700 px) ist der
  // Kopf aus → als Textknopf in einer schmalen Zeile ganz oben im Panel, rechtsbündig direkt unter den Reitern 01–04 — wie am Desktop über dem
  // Schritt und gleich beim Öffnen jedes Reiters zu sehen; der Entwurf-Hinweis mit „Rückgängig“ (#draft-note) folgt direkt darunter. Klick-
  // Logik bleibt in app.js. Kein Symbol auf der Bühne: „↺“ dort läse sich wie „Ansicht zurücksetzen“ und verwürfe das Design aus Versehen
  const reset = $('#btn-reset'), panel = $('.panel');
  if (reset && matchMedia('(max-width: 700px)').matches) {
    const row = document.createElement('p'); row.className = 'm-reset-row'; reset.className = 'linkbtn'; row.appendChild(reset);
    panel.insertBefore(row, $('#draft-note')?.parentElement === panel ? $('#draft-note') : panel.firstChild);
  }
  // Haptik auf allen Auswahl-Buttons
  $('.panel').addEventListener('click', (e) => {
    if (e.target.closest('.pattern-btn, .flow-btn, .preset-btn, .product-tab, .font-chip, .swatch, .check-row')) buzz();
  });
  $('.stage').addEventListener('click', (e) => {
    if (e.target.closest('.scene-chip')) buzz();
  });
}
