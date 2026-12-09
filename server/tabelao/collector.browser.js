// Executado DENTRO da página pública https://tabelao-online.web.app/ (via Playwright).
// O app é Flutter Web: o conteúdo é desenhado em canvas, então a leitura é feita pela
// árvore de acessibilidade (flt-semantics) — exatamente o que um leitor de tela vê.
// Para cada card: abre a ficha, lê os campos, captura o link "Tabela/Book" e fecha.
// Não usa credenciais nem acessa o banco de dados do app diretamente.
export async function collectInPage() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (f, ms = 5000) => {
    const t = Date.now();
    while (Date.now() - t < ms) { const v = f(); if (v) return v; await sleep(120); }
    return null;
  };
  const own = (e) => {
    const l = e.getAttribute('aria-label');
    if (l) return l.trim();
    let s = '';
    for (const c of e.childNodes) {
      if (c.nodeType === 3) s += c.textContent;
      else if (c.tagName && c.tagName !== 'FLT-SEMANTICS' && c.tagName !== 'FLT-SEMANTICS-CONTAINER') s += c.textContent;
    }
    return s.trim();
  };
  const seq = () => [...document.querySelectorAll('flt-semantics')].map((e) => ({ e, t: own(e) })).filter((x) => x.t);
  const dialog = () => { const s = seq(); return s.length && s[0].t === 'Caixa de diálogo' ? s : null; };

  // Liga a árvore de acessibilidade do Flutter.
  const ph = document.querySelector('flt-semantics-placeholder');
  if (ph) ph.click();
  await waitFor(() => document.querySelectorAll('flt-semantics').length > 20, 15000);

  const view = document.querySelector('flutter-view');
  const tapOutside = async () => {
    const o = { clientX: innerWidth - 20, clientY: innerHeight / 2, bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, isPrimary: true, pressure: 0.5, view: window };
    view.dispatchEvent(new PointerEvent('pointerdown', o));
    await sleep(60);
    view.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0, pressure: 0 }));
  };
  const opened = [];
  window.open = (u) => { opened.push(String(u)); return null; };

  const header = seq().map((x) => x.t);
  const totalLabel = header.find((t) => /\d+ empreendimentos/.test(t)) || null;

  const data = {};
  const cards = () => [...document.querySelectorAll('flt-semantics[role=group]')].filter((e) => (e.getAttribute('aria-label') || '').includes('\nEntrega\n'));
  let stale = 0;
  while (stale < 8) {
    let added = 0;
    for (const g of cards()) {
      const card = g.getAttribute('aria-label');
      const L = card.split('\n');
      const key = L.slice(0, 4).join('|');
      if (data[key]) continue;
      const name = L[2];
      g.click();
      const ok = await waitFor(() => { const d = dialog(); return d && d[1] && d[1].t === name ? d : null; });
      if (!ok) { for (let i = 0; i < 3 && dialog(); i++) { await tapOutside(); await sleep(600); } continue; }
      await sleep(400);
      const det = dialog().map((x) => x.t);
      const before = opened.length;
      const b = dialog().find((x) => x.t === 'Tabela/Book');
      if (b) { b.e.click(); await waitFor(() => opened.length > before, 3000); }
      data[key] = { card, det, link: opened.length > before ? opened[opened.length - 1] : null };
      added++;
      for (let i = 0; i < 4 && dialog(); i++) { await tapOutside(); await waitFor(() => !dialog(), 2000); }
      await sleep(250);
    }
    view.dispatchEvent(new WheelEvent('wheel', { clientX: innerWidth * 0.6, clientY: innerHeight * 0.6, deltaY: 250, bubbles: true, cancelable: true }));
    await sleep(700);
    stale = added ? 0 : stale + 1;
  }
  return { totalLabel, records: Object.values(data) };
}
