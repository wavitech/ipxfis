/* IPX FIS – app offline de Fichas de Inspeção de Serviço. by WGNR */
const APP_VER = '3.4'; /* 3 = três obras · .1 = hora por coluna · .2 = PDF no aparelho e no Drive · .3 = link de acesso e correção do limite de 50 mil caracteres · .4 = fichas de material (FIM/FVM) */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const NC = 7, STS = ['A','R','N/A','AR'];
const fmtD = iso => iso ? iso.split('-').reverse().join('/') : '';
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const formOf = code => FORMS.find(f => f.code === code);
const short = code => code.replace('IPX-SGQ-', '');

/* ---------- obras e PITs ---------- */
const CURTO = {acesso: 'Acesso KM 180', viaduto: 'Viaduto KM 171', passarela: 'Passarela São Luís'};
const OB = id => OBRAS.find(o => o.id === id) || OBRAS[0];
const obOf = f => f.ob || 'acesso';
const tagOf = p => /metálica/i.test(p.nome) ? 'EM ' : '';
const isMet = code => /FIS\.1[34]\b/.test(code);
const isF = r => (formOf(r.code) || {}).kind === 'fvm';
/* itens do PIT da obra que pedem este modelo */
function pitItems(ob, code) {
  const s = code.replace('IPX-SGQ-FIS.', ''), out = [];
  for (const p of OB(ob).pits) for (const it of p.items) if (it[4].includes(s)) out.push({tag: tagOf(p), doc: p.doc, it});
  return out;
}
/* "5.1 a 5.7; 13.1" a partir da lista de itens */
function pitTxt(L) {
  const parts = []; let tag = null;
  const groups = {}; L.forEach(x => { const [g, n] = x.it[0].split('.').map(Number); const k = x.tag + g; (groups[k] = groups[k] || {tag: x.tag, g, ns: []}).ns.push(n); });
  for (const k of Object.keys(groups)) { const {tag: t, g, ns} = groups[k]; ns.sort((a, b) => a - b);
    let a = ns[0], b = ns[0]; const runs = [];
    for (let i = 1; i <= ns.length; i++) { if (ns[i] === b + 1) b = ns[i]; else { runs.push(a === b ? g + '.' + a : g + '.' + a + ' a ' + g + '.' + b); a = b = ns[i]; } }
    const txt = runs.join(', '); parts.push((t && t !== tag ? t : '') + txt); tag = t; }
  return parts.join('; ');
}
/* chaves de itens escritas no campo "Item do PIT" */
function pitKeys(txt) {
  const keys = new Set(); let tag = '';
  for (let part of String(txt || '').split(/[;,·\/]/)) {
    part = part.trim(); if (/^EM\b/i.test(part)) { tag = 'EM '; part = part.replace(/^EM\s*/i, ''); }
    const m = part.match(/^(\d+)\.(\d+)\s*(?:a|-|–|até)\s*(\d+)\.(\d+)$/i);
    if (m && m[1] === m[3]) { for (let i = +m[2]; i <= +m[4]; i++) keys.add(tag + m[1] + '.' + i); continue; }
    const m2 = part.match(/^(\d+)\.(\d+|x)$/i);
    if (m2) keys.add(tag + m2[1] + '.' + (m2[2].toLowerCase() === 'x' ? '*' : +m2[2]));
  }
  return keys;
}
const obDef = (ob, k) => { const d = (CFG.obs || {})[ob] || {}; return d[k] != null && d[k] !== '' ? d[k] : k === 'obra' ? OB(ob).obra : ''; };
const obSel = () => `<div class="obsel" role="group" aria-label="Obra">${[['', 'Todas as obras'], ...OBRAS.map(o => [o.id, CURTO[o.id] || o.nome])].map(([id, n]) =>
  `<button data-obs="${id}" class="${(CFG.ob || '') === id ? 'on' : ''}" aria-pressed="${(CFG.ob || '') === id}">${esc(n)}</button>`).join('')}</div>`;
document.addEventListener('click', async e => { const b = e.target.closest('[data-obs]'); if (!b) return; CFG.ob = b.dataset.obs; await saveCfg(); refresh(); });

/* ---------- banco local (IndexedDB) ---------- */
let DB;
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('fis-impax', 1);
  r.onupgradeneeded = () => { const d = r.result;
    d.createObjectStore('fis', {keyPath: 'id'});
    d.createObjectStore('photos', {keyPath: 'id'}).createIndex('fisId', 'fisId');
    d.createObjectStore('kv'); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const getAll = async st => { const t = DB.transaction(st); return req(t.objectStore(st).getAll()); };
const get = async (st, k) => req(DB.transaction(st).objectStore(st).get(k));
const put = (st, v, k) => req(DB.transaction(st, 'readwrite').objectStore(st).put(v, k));
const del = (st, k) => req(DB.transaction(st, 'readwrite').objectStore(st).delete(k));
const photosOf = async id => (await req(DB.transaction('photos').objectStore('photos').index('fisId').getAll(id))).sort((a, b) => a.ord - b.ord || a.ts - b.ts);

let CFG = {ob: 'acesso', obs: {}, obra: '', ativo: '', prep: 'Wagner Correa', eng: '', fisc: '', seq: {}, srv: '', key: '', user: '', role: '', lastPull: 0, lastSync: 0};
const RO = () => CFG.role === 'view';
const saveCfg = () => put('kv', CFG, 'cfg');

/* ---------- UI helpers ---------- */
const view = $('#view');
let toastT;
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); };
const bar = (title, sub, back) => { $('#barTitle').textContent = title; $('#barSub').textContent = sub; barSub = sub; showSync(); $('#back').hidden = !back; $('#back').onclick = back || null; };
const modal = html => { const m = $('#modal'); m.innerHTML = `<div class="mb">${html}</div>`; m.hidden = false; return m; };
const closeModal = () => { $('#modal').hidden = true; $('#modal').innerHTML = ''; };
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

/* ---------- lista ---------- */
let filt = {q: '', code: '', st: ''};
async function home() {
  curView = 'home';
  bar('IPX FIS', CFG.ob ? OB(CFG.ob).nome : 'Todas as obras', null);
  const list = (await getAll('fis')).filter(f => !CFG.ob || obOf(f) === CFG.ob).sort((a, b) => b.updated - a.updated);
  const counts = {}; for (const p of await getAll('photos')) counts[p.fisId] = (counts[p.fisId] || 0) + 1;
  const show = list.filter(f => (!filt.code || f.code === filt.code) && (!filt.st || f.status === filt.st) &&
    (!filt.q || [f.num, f.local, f.ativo, f.pit, formOf(f.code)?.title].join(' ').toLowerCase().includes(filt.q.toLowerCase())));
  view.innerHTML = obSel() + tabs('f') + `
    <div class="row" style="margin-bottom:12px">
      <input type="search" id="fq" class="grow" placeholder="Buscar nº, local, estaca, bueiro…" value="${esc(filt.q)}" aria-label="Buscar">
      <select id="fc" class="grow" aria-label="Modelo"><option value="">Todos os modelos</option>${FORMS.filter(f => !CFG.ob || pitItems(CFG.ob, f.code).length || list.some(x => x.code === f.code)).map(f => `<option value="${f.code}" ${filt.code === f.code ? 'selected' : ''}>${short(f.code)} · ${esc(f.title)}</option>`).join('')}</select>
      <select id="fs" style="flex:0 1 170px" aria-label="Situação"><option value="">Toda situação</option><option ${filt.st === 'Rascunho' ? 'selected' : ''}>Rascunho</option><option ${filt.st === 'Concluída' ? 'selected' : ''}>Concluída</option></select>
    </div>
    <div class="list">${show.length ? show.map(f => { const fm = formOf(f.code) || {title: f.code}; const c = tally(f);
      return `<button class="it" data-open="${f.id}"><div><b>${esc(f.num)} · ${esc(fm.title)}</b><small>${CFG.ob ? '' : esc(CURTO[obOf(f)]) + ' · '}${esc(f.local || 'Sem local')} · ${esc(fmtD(f.inicio))}${f.pit ? ' · PIT ' + esc(f.pit) : ''}${f.createdBy ? ' · ' + esc(f.createdBy) : ''}</small></div>
        <span class="pill ${f.status === 'Concluída' ? 'c' : ''}">${esc(f.status)}</span>
        <div class="cnt"><span>A ${c.A}</span><span>R ${c.R}</span><span>N/A ${c['N/A']}</span><span>AR ${c.AR}</span><span>Fotos ${counts[f.id] || 0}</span>${CFG.srv ? (f.dirty ? '<span class="up">⏳ não enviada</span>' : '<span class="ok">☁ na nuvem</span>') : ''}</div></button>`; }).join('')
      : `<p class="empty">${list.length ? 'Nenhuma ficha com esses filtros.' : 'Nenhuma ficha ainda.<br>Toque em <b>+ Nova FIS</b> para começar.'}</p>`}</div>
    ${RO() ? '' : '<button class="btn p fab" id="new">+ Nova FIS</button>'}`;
  $('#fq').oninput = e => { filt.q = e.target.value; homeSoon(); };
  $('#fc').onchange = e => { filt.code = e.target.value; home(); };
  $('#fs').onchange = e => { filt.st = e.target.value; home(); };
  if ($('#new')) $('#new').onclick = pick;
  view.querySelectorAll('[data-open]').forEach(b => b.onclick = () => edit(b.dataset.open));
}
let hs; const homeSoon = () => { clearTimeout(hs); hs = setTimeout(async () => { const pos = $('#fq').selectionStart; await home(); const q = $('#fq'); q.focus(); q.setSelectionRange(pos, pos); }, 250); };
function tally(f) { const c = {A:0,R:0,'N/A':0,AR:0}; (f.res || []).forEach(r => r.forEach(v => { if (c[v] != null) c[v]++; })); return c; }


/* ---------- abas ---------- */
const tabs = on => `<div class="tabs"><button data-tab="f" class="${on === 'f' ? 'on' : ''}">Fichas</button><button data-tab="d" class="${on === 'd' ? 'on' : ''}">Painel</button></div>`;
document.addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (!t) return; t.dataset.tab === 'd' ? dash() : home(); });

/* ---------- painel (dashboard) ---------- */
let dF = {de: '', ate: '', q: '', falta: false};
const hasR = f => (f.res || []).some(r => r.slice(0, f.ncol).includes('R') && !r.slice(0, f.ncol).includes('AR'));
const fiscOk = f => !!(f.sig && f.sig.fisc && (f.sig.fisc.img || f.sig.fisc.data));
const barRow = (label, n, max, cls) => `<div class="br"><span>${esc(label)}</span><div><i class="${cls || ''}" style="width:${max ? Math.max(2, n / max * 100) : 0}%"></i></div><b>${n}</b></div>`;
async function dash() {
  curView = 'dash';
  bar('Painel da Qualidade', CFG.ob ? OB(CFG.ob).nome : 'Todas as obras', null);
  const allF = (await getAll('fis')).filter(f => !CFG.ob || obOf(f) === CFG.ob), counts = {}; for (const p of await getAll('photos')) counts[p.fisId] = (counts[p.fisId] || 0) + 1;
  const F = allF.filter(f => (!dF.de || (f.inicio || '') >= dF.de) && (!dF.ate || (f.inicio || '') <= dF.ate) &&
    (!dF.q || [f.local, f.ativo, f.num].join(' ').toLowerCase().includes(dF.q.toLowerCase())));
  const conc = F.filter(f => f.status === 'Concluída'), rasc = F.filter(f => f.status !== 'Concluída');
  const comR = F.filter(hasR), semFisc = conc.filter(f => !fiscOk(f));
  const velhas = rasc.filter(f => Date.now() - f.updated > 3 * 864e5);
  const fotos = F.reduce((s, f) => s + (counts[f.id] || 0), 0);
  const t = {A:0,R:0,'N/A':0,AR:0}; F.forEach(f => { const c = tally(f); for (const k in t) t[k] += c[k]; });
  const byForm = FORMS.map(fm => { const L = F.filter(f => f.code === fm.code); return {fm, n: L.length, c: L.filter(f => f.status === 'Concluída').length}; })
    .filter(x => x.n || (CFG.ob ? pitItems(CFG.ob, x.fm.code).length : false));
  const maxF = Math.max(1, ...byForm.map(x => x.n));
  /* cobertura do PIT: item coberto por ficha do mesmo modelo cujo campo "Item do PIT" inclui o item */
  const keysOf = new Map(F.map(f => [f.id, pitKeys(f.pit)]));
  const cover = ob => OB(ob).pits.map(p => { const tg = tagOf(p);
    const items = p.items.map(it => { const k = tg + it[0], kx = tg + it[0].split('.')[0] + '.*';
      const L = it[4].length ? F.filter(f => obOf(f) === ob && it[4].includes(f.code.replace('IPX-SGQ-FIS.', '')) && (keysOf.get(f.id).has(k) || keysOf.get(f.id).has(kx))) : [];
      return {it, st: !it[4].length ? 'doc' : L.some(f => f.status === 'Concluída') ? 'ok' : L.length ? 'wip' : 'no', n: L.length, f: L[0]}; });
    const withF = items.filter(x => x.st !== 'doc');
    return {p, items, tot: withF.length, ok: withF.filter(x => x.st === 'ok').length, doc: items.length - withF.length}; });
  const covAll = OBRAS.map(o => ({o, c: cover(o.id)}));
  const months = {}; F.forEach(f => { const m = (f.inicio || '').slice(0, 7); if (m) months[m] = (months[m] || 0) + 1; });
  const mk = Object.keys(months).sort().slice(-6), maxM = Math.max(1, ...mk.map(k => months[k]));
  const stL = {ok: 'FIS concluída', wip: 'Só rascunho', no: 'Sem FIS', doc: 'Documental / ensaio'};
  const pitRow = x => `<div class="pi ${x.st}"${x.f ? ` data-open="${x.f.id}" role="button" tabindex="0"` : ''}><b>${esc(x.it[0])}</b><span>${esc(x.it[1])}<small>${x.it[4].length ? x.it[4].map(c => /^FVM/.test(c) ? c : 'FIS.' + c).join(' · ') + ' · ' + x.n + ' ficha' + (x.n === 1 ? '' : 's') : 'Sem FIS: acompanhar no Painel do PIT'} · Impax ${esc(x.it[2])} / Vale ${esc(x.it[3])}</small></span><em>${stL[x.st]}</em></div>`;
  const pitSec = CFG.ob ? covAll.find(x => x.o.id === CFG.ob).c.map(({p, items, tot, ok, doc}) => `
    <details class="pd" open><summary><b>${esc(p.doc)}</b> · ${esc(p.nome)} <small>${ok} de ${tot} itens com FIS concluída · ${doc} documentais/ensaios</small></summary>
    <div class="prog"><i style="width:${tot ? ok / tot * 100 : 0}%"></i></div>
    <div class="pit">${items.filter(x => x.st !== 'doc' && (!dF.falta || x.st !== 'ok')).map(pitRow).join('') || '<p class="hint">Nada faltando. 👍</p>'}</div></details>`).join('')
    : `<div class="obc">${covAll.map(({o, c}) => { const ok = c.reduce((s, x) => s + x.ok, 0), tot = c.reduce((s, x) => s + x.tot, 0), n = allF.filter(f => obOf(f) === o.id).length;
      return `<button class="ocard" data-obs="${o.id}"><b>${esc(o.nome)}</b><small>${esc(o.local)} · ${c.map(x => x.p.doc.replace(/^PI-\d+KF-Q-/, '')).join(' + ')}</small>
        <div class="prog"><i style="width:${tot ? ok / tot * 100 : 0}%"></i></div><span>${ok} de ${tot} itens do PIT com FIS concluída · ${n} ficha${n === 1 ? '' : 's'}</span></button>`; }).join('')}</div>`;
  const pend = [...(CFG.srv ? F.filter(f => f.dirty).map(f => [f, 'Ainda não enviada para a nuvem']) : []), ...comR.map(f => [f, 'Item reprovado (R) sem reinspeção']), ...semFisc.map(f => [f, 'Concluída sem assinatura/data da fiscalização']), ...velhas.map(f => [f, 'Rascunho parado há mais de 3 dias'])];
  view.innerHTML = obSel() + tabs('d') + `
  <div class="row" style="margin-bottom:12px">
    <label class="f" style="flex:1 1 140px">De<input type="date" id="dDe" value="${esc(dF.de)}"></label>
    <label class="f" style="flex:1 1 140px">Até<input type="date" id="dAte" value="${esc(dF.ate)}"></label>
    <label class="f grow">Local / ativo<input type="search" id="dQ" value="${esc(dF.q)}" placeholder="Ex.: bueiro 8, est. 93"></label>
  </div>
  <div class="kpis">
    <div><b>${F.length}</b><span>Fichas</span></div><div class="g"><b>${conc.length}</b><span>Concluídas</span></div>
    <div class="y"><b>${rasc.length}</b><span>Rascunhos</span></div><div class="r"><b>${comR.length}</b><span>Com reprovação aberta</span></div>
    <div class="r"><b>${semFisc.length}</b><span>Sem assinatura da fiscal</span></div><div><b>${fotos}</b><span>Fotos</span></div>
  </div>
  <section class="sec"><h3>Cobertura do PIT${CFG.ob ? `<label class="hint" style="margin-left:auto;display:flex;gap:6px;align-items:center"><input type="checkbox" id="dFalta" ${dF.falta ? 'checked' : ''}> só o que falta</label>` : ''}</h3>
    ${pitSec}
    <p class="hint">Um item do PIT conta como feito quando existe ficha concluída do modelo pedido e o campo "Item do PIT" da ficha inclui esse item.</p>
  </section>
  <section class="sec"><h3>Pendências (${pend.length})</h3>
    ${pend.length ? `<div class="list">${pend.map(([f, why]) => `<button class="it" data-open="${f.id}"><div><b>${esc(f.num)} · ${esc(f.local || f.ativo || 'Sem local')}</b><small>${esc(why)}</small></div><span class="pill">${esc(f.status)}</span></button>`).join('')}</div>` : '<p class="hint">Nenhuma pendência. 👍</p>'}
  </section>
  <section class="sec"><h3>Fichas por modelo</h3>
    ${byForm.map(x => `<div class="br"><span>${short(x.fm.code)} · ${esc(x.fm.title)}</span><div><i class="g" style="width:${x.c / maxF * 100}%"></i><i class="y" style="width:${(x.n - x.c) / maxF * 100}%"></i></div><b>${x.c}/${x.n}</b></div>`).join('')}
    <p class="hint"><span class="lg g"></span> concluídas &nbsp; <span class="lg y"></span> rascunhos</p>
  </section>
  <section class="sec"><h3>Fichas por técnico</h3>${(() => { const by = {}; F.forEach(f => { const k = f.createdBy || 'Sem nome'; by[k] = by[k] || {n: 0, c: 0}; by[k].n++; if (f.status === 'Concluída') by[k].c++; });
      const ks = Object.keys(by).sort((x, y) => by[y].n - by[x].n), mx = Math.max(1, ...ks.map(k => by[k].n));
      return ks.length ? ks.map(k => `<div class="br"><span>${esc(k)}</span><div><i class="g" style="width:${by[k].c / mx * 100}%"></i><i class="y" style="width:${(by[k].n - by[k].c) / mx * 100}%"></i></div><b>${by[k].c}/${by[k].n}</b></div>`).join('') : '<p class="hint">Sem fichas.</p>'; })()}
    ${CFG.srv ? `<p class="hint">Dados da equipe sincronizados${CFG.lastSync ? ' em ' + new Date(CFG.lastSync).toLocaleString('pt-BR') : ''}.</p>` : '<p class="hint">Conecte a sincronização (⚙) para ver as fichas de toda a equipe.</p>'}
  </section>
  <section class="sec"><h3>Resultado dos itens inspecionados</h3>
    ${barRow('A – Aprovado', t.A, Math.max(1, t.A, t.R, t['N/A'], t.AR), 'g')}${barRow('AR – Aprovado após reinspeção', t.AR, Math.max(1, t.A, t.R, t['N/A'], t.AR), 'y')}
    ${barRow('R – Reprovado', t.R, Math.max(1, t.A, t.R, t['N/A'], t.AR), 'r')}${barRow('N/A – Não se aplica', t['N/A'], Math.max(1, t.A, t.R, t['N/A'], t.AR), 'n')}
  </section>
  <section class="sec"><h3>Fichas por mês</h3>${mk.length ? mk.map(k => barRow(k.split('-').reverse().join('/'), months[k], maxM)).join('') : '<p class="hint">Sem fichas no período.</p>'}</section>
  <section class="sec"><h3>Exportar</h3>
    <div class="row"><button class="btn k" id="dCsv">Planilha das fichas (.csv)</button></div>
    <p class="hint">Abre no Excel: nº, modelo, local, datas, situação, contagem A/R/N/A/AR, fotos e assinaturas. Use para o relatório mensal e o databook.</p></section>`;
  $('#dDe').onchange = e => { dF.de = e.target.value; dash(); };
  $('#dAte').onchange = e => { dF.ate = e.target.value; dash(); };
  let tq; $('#dQ').oninput = e => { clearTimeout(tq); dF.q = e.target.value; tq = setTimeout(async () => { await dash(); const q = $('#dQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 400); };
  view.querySelectorAll('[data-open]').forEach(b => { b.onclick = () => edit(b.dataset.open); b.onkeydown = e => { if (e.key === 'Enter') edit(b.dataset.open); }; });
  if ($('#dFalta')) $('#dFalta').onchange = e => { dF.falta = e.target.checked; dash(); };
  $('#dCsv').onclick = () => {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = [['Nº','Obra (PIT)','Modelo','Título','Obra','Ativo','Local','PIT','Início','Término','Situação','A','R','N/A','AR','Reprovação aberta','Fotos','Preenchimento','Engenheiro','Fiscalização','Data fiscal','Criado por','Atualizado por']]
      .concat(F.map(f => { const c = tally(f), fm = formOf(f.code) || {title: ''}; return [f.num, OB(obOf(f)).nome, short(f.code), fm.title, f.obra, f.ativo, f.local, f.pit, fmtD(f.inicio), fmtD(f.termino), f.status, c.A, c.R, c['N/A'], c.AR, hasR(f) ? 'Sim' : 'Não', counts[f.id] || 0, f.sig.prep.nome, f.sig.eng.nome, f.sig.fisc.nome, fmtD(f.sig.fisc.data), f.createdBy || '', f.updatedBy || '']; }));
    const blob = new Blob(['\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n')], {type: 'text/csv'}), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `Painel_FIS_${CFG.ob || 'todas'}_${today()}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
}

/* ---------- escolher modelo ---------- */
function pick() {
  curView = 'pick';
  if (!CFG.ob) {
    bar('Nova FIS', 'De qual obra?', home);
    view.innerHTML = `<div class="forms">${OBRAS.map(o => `<button class="fc" data-po="${o.id}"><b>${esc(o.pits.map(p => p.doc).join(' + '))}</b><span>${esc(o.nome)}</span><small>${esc(o.local)}</small></button>`).join('')}</div>`;
    view.querySelectorAll('[data-po]').forEach(b => b.onclick = async () => { CFG.ob = b.dataset.po; await saveCfg(); pick(); });
    return;
  }
  bar('Nova FIS', OB(CFG.ob).nome, home);
  const card = f => { const L = pitItems(CFG.ob, f.code), hp = L.some(x => x.it[2] === 'HP' || x.it[3] === 'HP');
    return `<button class="fc" data-c="${f.code}"><b>${f.code} · Rev. ${f.rev}</b><span>${esc(f.title)}</span><small>${f.items.length} itens${L.length ? ' · PIT ' + esc(pitTxt(L)) + (hp ? ' · <i class="hp">HP</i>' : '') : ''}</small></button>`; };
  const noPit = FORMS.filter(f => !pitItems(CFG.ob, f.code).length), inPit = FORMS.filter(f => pitItems(CFG.ob, f.code).length);
  const groups = [...new Set(inPit.map(f => f.grupo))];
  view.innerHTML = `<p class="hint">Modelos que o PIT da obra pede, por grupo. <i class="hp">HP</i> = ponto de espera: convoque a fiscalização antes de executar.</p>` +
    groups.map(g => `<div class="gl">${esc(g)}</div><div class="forms">${inPit.filter(f => f.grupo === g).map(card).join('')}</div>`).join('') +
    (noPit.length ? `<details class="pd"><summary><b>Outros modelos</b> <small>${noPit.length} que o PIT desta obra não cita</small></summary><div class="forms" style="margin-top:8px">${noPit.map(card).join('')}</div></details>` : '');
  view.querySelectorAll('[data-c]').forEach(b => b.onclick = () => create(b.dataset.c));
}
async function nextNum(ob, code) {
  const k = ob + '|' + code;
  if (CFG.seq[k] == null) CFG.seq[k] = ob === 'acesso' ? (CFG.seq[code] || 0) : 0;
  CFG.seq[k]++; await saveCfg();
  return OB(ob).pre + '-' + short(code) + '-' + String(CFG.seq[k]).padStart(3, '0');
}
async function create(code) {
  const f = formOf(code), ob = CFG.ob || 'acesso';
  if (f.kind === 'fvm') {
    const rec = {id: uid(), ob, code, kind: 'fvm', num: await nextNum(ob, code), obra: obDef(ob, 'obra'), ativo: f.title, local: '', pit: pitTxt(pitItems(ob, code)), inicio: today(), termino: '',
      ncol: 0, cols: [], ct: [], ent: [], res: f.items.map(() => []), iobs: f.items.map(() => ''), obs: '',
      sig: {prep: {nome: CFG.prep, data: '', img: ''}, eng: {nome: obDef(ob, 'eng'), data: '', img: ''}, fisc: {nome: obDef(ob, 'fisc'), data: '', img: ''}},
      status: 'Rascunho', created: Date.now(), updated: Date.now(), createdBy: CFG.user, dirty: true};
    R = rec; addEnt(); await put('fis', rec); syncSoon(); return edit(rec.id);
  }
  const rec = {id: uid(), ob, code, num: await nextNum(ob, code), obra: obDef(ob, 'obra'), ativo: obDef(ob, 'ativo'), local: '', pit: pitTxt(pitItems(ob, code)), li: isMet(code) ? 'Fábrica' : '', fab: '', inicio: today(), termino: '',
    ncol: 1, cols: Array(NC).fill(''), ct: Array(NC).fill(''), res: f.items.map(() => Array(NC).fill('')), iobs: f.items.map(() => ''), obs: '',
    sig: {prep: {nome: CFG.prep, data: '', img: ''}, eng: {nome: obDef(ob, 'eng'), data: '', img: ''}, fisc: {nome: obDef(ob, 'fisc'), data: '', img: ''}},
    status: 'Rascunho', created: Date.now(), updated: Date.now(), createdBy: CFG.user, dirty: true};
  await put('fis', rec); syncSoon(); edit(rec.id);
}

/* ---------- editor ---------- */
let R = null, col = 0, saveT;
const save = (now) => { if (RO()) return Promise.resolve(); clearTimeout(saveT); R.updated = Date.now(); R.dirty = true; R.updatedBy = CFG.user; syncSoon(); const go = () => put('fis', R).catch(() => toast('Não consegui salvar no aparelho.')); if (now) return go(); saveT = setTimeout(go, 400); };
async function edit(id) {
  curView = 'edit';
  R = await get('fis', id); if (!R) return home(); col = 0;
  const f = formOf(R.code);
  bar(R.num, f.title, () => { save(true); home(); });
  view.innerHTML = `
  <section class="sec"><h3><span>1</span> Identificação</h3>
    <div class="grid2">
      <label class="f">Obra do PIT<select id="eOb">${OBRAS.map(o => `<option value="${o.id}" ${obOf(R) === o.id ? 'selected' : ''}>${esc(o.nome)}</option>`).join('')}</select></label>
      <label class="f">Obra (texto da ficha)<input type="text" data-k="obra" value="${esc(R.obra)}"></label>
      <label class="f">${isF(R) ? 'Material' : 'Ativo / elemento'}<input type="text" data-k="ativo" value="${esc(R.ativo)}" placeholder="${isF(R) ? 'Ex.: Vergalhão CA-50' : 'Ex.: Bueiro 8 – Est. 74+15,36'}"></label>
      <label class="f">${isF(R) ? 'Local de armazenamento / destino' : 'Local'}<input type="text" data-k="local" value="${esc(R.local)}" placeholder="${isF(R) ? 'Ex.: Pátio de aço – canteiro' : 'Ex.: Est. 93 a 100 – camada 02'}"></label>
      <label class="f">Item do PIT<input type="text" data-k="pit" value="${esc(R.pit)}" placeholder="Ex.: 5.3, 5.6 ou 5.1 a 5.7"></label>
      ${isMet(R.code) ? `<label class="f">Local da inspeção<select data-k="li">${['', 'Fábrica', 'Campo'].map(v => `<option ${R.li === v ? 'selected' : ''} value="${v}">${v || '—'}</option>`).join('')}</select></label>
      <label class="f">Fabricante (subfornecedor)<input type="text" data-k="fab" value="${esc(R.fab)}" placeholder="Nome do fabricante da estrutura"></label>` : ''}
      ${isF(R) ? '' : `<label class="f">Início<input type="date" data-k="inicio" value="${esc(R.inicio)}"></label>
      <label class="f">Término<input type="date" data-k="termino" value="${esc(R.termino)}"></label>`}
    </div>
    <p class="hint">${isF(R) ? `Ficha de inspeção de material ${f.code} (formato IPX-SGQ-FORM.03.3)` : `Modelo ${f.code} · Rev. ${f.rev} · ${f.data}`}. Nº da ficha: <b>${esc(R.num)}</b></p>
    <div id="pitBox"></div>
  </section>
  ${isF(R) ? `<section class="sec"><h3><span>2</span> Entregas recebidas</h3>
    <p class="hint">Uma entrega por NF / carregamento. Marque cada verificação: A = Aprovado · R = Reprovado · N/A = Não se aplica · AR = Aprovado após reinspeção. Material reprovado: identificar com a placa "Material não conforme", segregar e devolver (IPX-SGQ-PO.03 – 4.2.3).</p>
    <div id="ents"></div>
    <button class="btn p" id="addEnt" style="margin-top:10px">+ Nova entrega</button>
  </section>` : `<section class="sec"><h3><span>2</span> Colunas de inspeção</h3>
    <p class="hint">Cada coluna é uma inspeção com a sua hora (até ${NC}). Para inspecionar de novo em outro horário na mesma FIS, aumente "Quantas colunas" e marque a coluna seguinte. A hora entra sozinha ao marcar o primeiro item; ajuste se precisar.</p>
    <div class="row"><label class="f" style="width:150px">Quantas colunas<select id="ncol">${[1,2,3,4,5,6,7].map(n => `<option ${R.ncol === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="grid2" id="cols" style="margin-top:8px"></div>
  </section>
  <section class="sec"><h3><span>3</span> Verificação</h3>
    <div class="colbar" id="colbar"></div>
    <div class="row" style="margin:8px 0"><button class="btn s" id="allA">Marcar vazios como A</button><span class="hint">A = Aprovado · R = Reprovado · N/A = Não se aplica · AR = Aprovado após reinspeção</span></div>
    <div id="cks"></div>
  </section>`}
  <section class="sec"><h3><span>4</span> Fotos</h3>
    <div class="row" style="margin-bottom:10px">
      <label class="btn p">📷 Tirar foto<input type="file" accept="image/*" capture="environment" id="cam" hidden></label>
      <label class="btn">Da galeria<input type="file" accept="image/*" multiple id="gal" hidden></label>
      <span class="hint">As fotos saem no relatório fotográfico junto com a FIS.</span>
    </div>
    <div class="photos" id="photos"></div>
  </section>
  <section class="sec"><h3><span>5</span> Observação</h3>
    <textarea data-k="obs" placeholder="Pendências, nº de laudos, NF, FVM, referência de projeto…">${esc(R.obs)}</textarea>
  </section>
  <section class="sec"><h3><span>6</span> Assinaturas</h3>
    <div class="sigs" id="sigs"></div>
    <p class="hint">Assine com o dedo na tela ou deixe em branco para assinar à caneta no papel.</p>
  </section>
  <section class="sec"><h3><span>7</span> Finalizar</h3>
    <div class="row">
      <label class="f" style="width:170px">Situação<select data-k="status"><option ${R.status === 'Rascunho' ? 'selected' : ''}>Rascunho</option><option ${R.status === 'Concluída' ? 'selected' : ''}>Concluída</option></select></label>
      <button class="btn k" id="prt">🖨 Imprimir</button>
      <button class="btn k" id="pdfDl">📄 Baixar PDF</button>
      ${CFG.srv && !RO() ? '<button class="btn p" id="pdfDr">☁ Salvar PDF no Drive</button>' : ''}
      <button class="btn" id="dup">Duplicar</button>
      <button class="btn d" id="delf">Excluir</button>
    </div>
    <p class="hint" id="pdfSt"></p>
    <p class="hint">"Baixar PDF" gera o arquivo no próprio aparelho (funciona sem internet): A4 deitado, no layout da FIS, com o relatório fotográfico.${CFG.srv ? ' Ficha <b>Concluída</b> vai sozinha para o Drive, na pasta da ficha, e é atualizada quando você mexe nela.' : ''}</p>
  </section>`;
  view.querySelectorAll('[data-k]').forEach(e => e.addEventListener('input', () => { R[e.dataset.k] = e.value; save(); }));
  drawPitBox();
  $('#eOb').onchange = e => { const old = obOf(R); R.ob = e.target.value; if (!R.obra || R.obra === obDef(old, 'obra')) R.obra = obDef(R.ob, 'obra'); R.pit = pitTxt(pitItems(R.ob, R.code)); save(); edit(R.id); };
  if (isF(R)) { $('#addEnt').onclick = () => { if (R.ent.length >= 15) return toast('Máximo de 15 entregas por ficha. Crie outra ficha (Duplicar).'); addEnt(); save(); drawEnts(); };
  } else {
  $('#ncol').onchange = e => { R.ncol = +e.target.value; if (col >= R.ncol) col = 0; save(); drawCols(); drawBar(); drawCks(); };
  $('#allA').onclick = () => { R.res.forEach(r => { if (!r[col]) r[col] = 'A'; }); if (!R.ct) R.ct = Array(NC).fill(''); if (!R.ct[col]) { R.ct[col] = nowHM(); drawCols(); drawBar(); } save(); drawCks(); };
  }
  $('#cam').onchange = e => addPhotos(e.target.files, e.target);
  $('#gal').onchange = e => addPhotos(e.target.files, e.target);
  $('#prt').onclick = () => printFis(R.id);
  $('#pdfDl').onclick = downloadPdf;
  if ($('#pdfDr')) $('#pdfDr').onclick = async () => { R.pdfNow = true; await save(true); syncSoon(); toast(navigator.onLine ? 'Gerando o PDF e enviando ao Drive…' : 'Sem internet: o PDF vai para o Drive assim que conectar.'); drawPdfSt(); };
  drawPdfSt();
  $('#dup').onclick = dup; $('#delf').onclick = delFis;
  if (isF(R)) drawEnts(); else { drawCols(); drawBar(); drawCks(); }
  drawPhotos(); drawSigs();
  if (RO()) { view.classList.add('ro'); view.querySelectorAll('input,select,textarea').forEach(e => e.disabled = true);
    view.querySelectorAll('#allA,#dup,#delf,#addEnt,[data-eall],[data-edel],[data-sa],[data-sc],label.btn').forEach(e => e.remove()); } else view.classList.remove('ro');
}
function drawPitBox() {
  const L = pitItems(obOf(R), R.code), keys = pitKeys(R.pit);
  $('#pitBox').innerHTML = L.length ? `<details class="pd"><summary><b>O que o PIT pede com este modelo</b> <small>${L.length} itens · toque para marcar/desmarcar</small></summary><div class="pchips">${L.map(x => { const k = x.tag + x.it[0], on = keys.has(k) || keys.has(x.tag + x.it[0].split('.')[0] + '.*');
    return `<button type="button" class="pc ${on ? 'on' : ''}" data-pk="${esc(k)}" aria-pressed="${on}"><b>${esc(k)}</b> ${esc(x.it[1])} <i class="${x.it[2] === 'HP' || x.it[3] === 'HP' ? 'hp' : 'wp'}">${esc(x.it[2])}/${esc(x.it[3])}</i></button>`; }).join('')}</div></details>`
    : '<p class="hint">O PIT desta obra não cita este modelo.</p>';
  $('#pitBox').querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { if (RO()) return;
    const sel = L.filter(x => { const k = x.tag + x.it[0]; const on = keys.has(k) || keys.has(x.tag + x.it[0].split('.')[0] + '.*'); return k === b.dataset.pk ? !on : on; });
    R.pit = pitTxt(sel); view.querySelector('[data-k="pit"]').value = R.pit; save(); drawPitBox(); $('#pitBox details').open = true; });
}
function drawCols() {
  if (!R.ct) R.ct = Array(NC).fill('');
  $('#cols').innerHTML = Array.from({length: R.ncol}, (_, i) => `<div class="cbox"><b>Coluna ${i + 1}</b>
    <div class="crow"><label class="f">Hora<input type="time" data-ct="${i}" value="${esc(R.ct[i] || '')}"></label>
    <button type="button" class="btn s" data-now="${i}">Agora</button>
    <label class="f" style="flex:1">Local / camada (opcional)<input type="text" data-col="${i}" value="${esc(R.cols[i])}" placeholder="Ex.: Est. 93, LE"></label></div></div>`).join('');
  $('#cols').querySelectorAll('[data-ct]').forEach(e => e.oninput = () => { R.ct[+e.dataset.ct] = e.value; save(); drawBar(); });
  $('#cols').querySelectorAll('[data-now]').forEach(b => b.onclick = () => { const i = +b.dataset.now; R.ct[i] = nowHM(); $('#cols').querySelector(`[data-ct="${i}"]`).value = R.ct[i]; save(); drawBar(); });
  if (RO()) $('#cols').querySelectorAll('input,button').forEach(e => e.disabled = true);
  $('#cols').querySelectorAll('[data-col]').forEach(e => e.oninput = () => { R.cols[+e.dataset.col] = e.value; save(); drawBar(); });
}
const nowHM = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const colTxt = (r, i) => [(r.ct || [])[i], r.cols[i]].filter(Boolean).join(' · ');
const colName = i => colTxt(R, i) || ('Coluna ' + (i + 1));
function drawBar() {
  $('#colbar').innerHTML = R.ncol > 1 ? Array.from({length: R.ncol}, (_, i) => `<button data-cb="${i}" class="${i === col ? 'on' : ''}">${esc(colName(i))}</button>`).join('') : '';
  $('#colbar').querySelectorAll('[data-cb]').forEach(b => b.onclick = () => { col = +b.dataset.cb; drawBar(); drawCks(); });
}
function drawCks() {
  const f = formOf(R.code);
  $('#cks').innerHTML = f.items.map((it, i) => {
    const v = R.res[i][col], oth = R.ncol > 1 ? R.res[i].slice(0, R.ncol).map((x, j) => j === col ? '' : `<span>${esc(colName(j))}: ${x || '–'}</span>`).join('') : '';
    return `<div class="ck" data-i="${i}"><div class="q"><i>${i + 1}</i><span>${esc(it[0])}</span></div>
      <div class="m">${esc(it[1])} · Tolerância: ${esc(it[2])}</div>
      <div class="seg">${STS.map(s => `<button class="${s.replace('/', '')} ${v === s ? 'on' : ''}" data-s="${s}" aria-pressed="${v === s}">${s}</button>`).join('')}<button class="ob" data-o>${R.iobs[i] ? 'Obs. ✎' : '+ Obs.'}</button></div>
      ${oth ? `<div class="others">${oth}</div>` : ''}
      <div class="iobs" ${R.iobs[i] ? '' : 'hidden'}><input type="text" value="${esc(R.iobs[i])}" placeholder="Observação deste item"></div></div>`;
  }).join('');
}
$('#view').addEventListener('click', e => {
  const s = e.target.closest('.seg [data-s]');
  if (s) { const ck = s.closest('.ck'), i = +ck.dataset.i;
    if (ck.dataset.e != null) { if (RO()) return; const j = +ck.dataset.e; R.res[i][j] = R.res[i][j] === s.dataset.s ? '' : s.dataset.s; save();
      ck.querySelectorAll('[data-s]').forEach(b => { const on = R.res[i][j] === b.dataset.s; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); entChip(j); return; }
    R.res[i][col] = R.res[i][col] === s.dataset.s ? '' : s.dataset.s;
    if (!R.ct) R.ct = Array(NC).fill(''); if (R.res[i][col] && !R.ct[col]) { R.ct[col] = nowHM(); const t = $('#cols') && $('#cols').querySelector(`[data-ct="${col}"]`); if (t) t.value = R.ct[col]; drawBar(); } save();
    ck.querySelectorAll('[data-s]').forEach(b => { const on = R.res[i][col] === b.dataset.s; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); return; }
  const o = e.target.closest('.seg [data-o]');
  if (o) { const box = o.closest('.ck').querySelector('.iobs'); box.hidden = false; box.querySelector('input').focus(); }
});
$('#view').addEventListener('input', e => {
  const ck = e.target.closest('.iobs'); if (!ck) return;
  const i = +ck.closest('.ck').dataset.i; R.iobs[i] = e.target.value; save();
  ck.closest('.ck').querySelector('[data-o]').textContent = R.iobs[i] ? 'Obs. ✎' : '+ Obs.';
});

/* ---------- FVM: entregas ---------- */
function syncCols() { R.ncol = R.ent.length; R.cols = R.ent.map(e => [fmtD(e.data), e.nf ? 'NF ' + e.nf : ''].filter(Boolean).join(' · ')); R.ct = R.ent.map(() => ''); }
function addEnt() { const f = formOf(R.code); R.ent.push({data: today(), nf: '', forn: '', lote: '', esp: '', qtd: '', un: f.un || '', cert: '', st: '', obs: ''}); R.res.forEach(r => r.push('')); syncCols(); }
const entAuto = (r, j) => { const v = r.res.map(x => x[j]); return v.some(x => x === 'R') ? 'REPROVADO' : v.some(x => !x) ? 'PENDENTE' : 'APROVADO'; };
const entSt = (r, j) => r.ent[j].st || entAuto(r, j);
const stCls = s => ({APROVADO: 'ok', PARCIAL: 'wip', REPROVADO: 'no', PENDENTE: 'pend'})[s] || 'pend';
function entChip(j) { const el = view.querySelector(`.ent[data-e="${j}"] .est`); if (el) { const s = entSt(R, j); el.textContent = s; el.className = 'est ' + stCls(s); } }
function drawEnts() {
  const f = formOf(R.code), F2 = (j, k, lab, o = {}) => `<label class="f"${o.st ? ` style="${o.st}"` : ''}>${lab}<input type="${o.t || 'text'}" data-ef="${k}" value="${esc(R.ent[j][k])}"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.im ? ` inputmode="${o.im}"` : ''}></label>`;
  $('#ents').innerHTML = R.ent.length ? R.ent.map((e, j) => `<div class="ent" data-e="${j}">
    <div class="eh"><b>Entrega ${j + 1}</b><span class="est ${stCls(entSt(R, j))}">${entSt(R, j)}</span>
      <span style="flex:1"></span><button class="btn s" data-eall>Marcar vazios como A</button><button class="btn s d" data-edel>Remover</button></div>
    <div class="grid2">${F2(j, 'data', 'Data do recebimento', {t: 'date'})}${F2(j, 'nf', 'Nota fiscal', {im: 'numeric'})}${F2(j, 'forn', 'Fornecedor')}${F2(j, 'lote', 'Lote / corrida / romaneio')}
      ${F2(j, 'esp', 'Especificação', {ph: f.esp})}<div class="crow">${F2(j, 'qtd', 'Quantidade', {im: 'decimal', st: 'flex:1'})}${F2(j, 'un', 'Unid.', {st: 'width:80px'})}</div>
      ${F2(j, 'cert', 'Certificado / laudo nº')}
      <label class="f">Situação da entrega<select data-ef="st">${[['', 'Automática (pelas marcações)'], ['APROVADO', 'APROVADO'], ['PARCIAL', 'PARCIAL – parte recusada'], ['REPROVADO', 'REPROVADO']].map(([v, t]) => `<option value="${v}" ${e.st === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
    <div class="eck">${f.items.map((it, i) => { const v = R.res[i][j]; return `<div class="ck" data-i="${i}" data-e="${j}"><div class="q"><i>${i + 1}</i><span>${esc(it[0])}</span></div>
      <div class="m">${esc(it[1])} · Critério: ${esc(it[2])}</div>
      <div class="seg">${STS.map(s => `<button class="${s.replace('/', '')} ${v === s ? 'on' : ''}" data-s="${s}" aria-pressed="${v === s}">${s}</button>`).join('')}</div></div>`; }).join('')}</div>
    ${F2(j, 'obs', 'Observação da entrega', {ph: 'Ex.: 3 tubos com quebra de bolsa devolvidos – NF de devolução 123'})}</div>`).join('')
    : '<p class="hint">Nenhuma entrega ainda.</p>';
  $('#ents').querySelectorAll('[data-ef]').forEach(el => el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
    const j = +el.closest('.ent').dataset.e, k = el.dataset.ef; R.ent[j][k] = el.value; if (k === 'data' || k === 'nf') syncCols(); if (k === 'st') entChip(j); save(); }));
  $('#ents').querySelectorAll('[data-eall]').forEach(b => b.onclick = () => { const j = +b.closest('.ent').dataset.e; R.res.forEach(r => { if (!r[j]) r[j] = 'A'; }); save(); drawEnts(); });
  $('#ents').querySelectorAll('[data-edel]').forEach(b => b.onclick = () => { const j = +b.closest('.ent').dataset.e;
    const m = modal(`<h3>Remover a entrega ${j + 1}?</h3><div class="row"><button class="btn d" id="yes">Remover</button><button class="btn" id="no">Cancelar</button></div>`);
    m.querySelector('#no').onclick = closeModal;
    m.querySelector('#yes').onclick = () => { R.ent.splice(j, 1); R.res.forEach(r => r.splice(j, 1)); syncCols(); save(); closeModal(); drawEnts(); }; });
  if (RO()) $('#ents').querySelectorAll('input,select,button').forEach(e => e.disabled = true);
}

/* ---------- fotos ---------- */
async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, {imageOrientation: 'from-image'}); } catch (e) { bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); }); }
  const M = 1600, k = Math.min(1, M / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', 0.82));
}
async function addPhotos(files, input) {
  if (!files || !files.length) return;
  const have = (await photosOf(R.id)).length; let n = 0;
  toast('Processando fotos…');
  for (const file of files) {
    try { const blob = await shrink(file);
      await put('photos', {id: uid(), fisId: R.id, blob, caption: '', item: -1, ord: have + n, ts: file.lastModified || Date.now(), up: false}); n++; }
    catch (e) { toast('Uma foto não pôde ser lida.'); }
  }
  input.value = ''; drawPhotos(); syncSoon(); toast(n + (n === 1 ? ' foto adicionada' : ' fotos adicionadas'));
}
let urls = [];
async function drawPhotos() {
  urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
  const ps = await photosOf(R.id), f = formOf(R.code);
  $('#photos').innerHTML = ps.length ? ps.map((p, k) => { let u = ''; if (p.blob) { u = URL.createObjectURL(p.blob); urls.push(u); }
    return `<div class="ph" data-p="${p.id}"><img src="${u}" alt="${p.blob ? 'Foto ' + (k + 1) : 'Baixando foto…'}" ${p.blob ? '' : 'data-need="1"'}><div class="pb">
      <input type="text" data-pc value="${esc(p.caption)}" placeholder="Legenda da foto ${k + 1}">
      <select data-pi><option value="-1">${isF(R) ? 'Entrega: geral' : 'Item: geral'}</option>${(isF(R) ? R.ent.map((e, i) => `Entrega ${i + 1}${e.nf ? ' – NF ' + e.nf : ''}`) : f.items.map((it, i) => `Item ${i + 1}`)).map((t, i) => `<option value="${i}" ${p.item === i ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      ${RO() ? '' : '<button class="x" data-px>Excluir foto</button>'}</div></div>`; }).join('') : '<p class="hint">Nenhuma foto ainda.</p>';
  for (const im of $('#photos').querySelectorAll('img[data-need]')) { const id = im.closest('.ph').dataset.p;
    fetchPhoto(id).then(b => { if (b && im.isConnected) { const u = URL.createObjectURL(b); urls.push(u); im.src = u; im.removeAttribute('data-need'); } }); }
}
$('#view').addEventListener('change', async e => {
  const ph = e.target.closest('.ph'); if (!ph) return;
  const p = await get('photos', ph.dataset.p); if (!p) return;
  if (e.target.matches('[data-pc]')) p.caption = e.target.value;
  if (e.target.matches('[data-pi]')) p.item = +e.target.value;
  if (p.up) p.metaDirty = true;
  await put('photos', p); syncSoon();
});
$('#view').addEventListener('click', async e => {
  const x = e.target.closest('[data-px]'); if (!x) return;
  const id = x.closest('.ph').dataset.p;
  const m = modal(`<h3>Excluir esta foto?</h3><div class="row"><button class="btn d" id="yes">Excluir</button><button class="btn" id="no">Cancelar</button></div>`);
  m.querySelector('#no').onclick = closeModal;
  m.querySelector('#yes').onclick = async () => { await del('photos', id); await tomb('photos', id); closeModal(); drawPhotos(); };
});

/* ---------- assinaturas ---------- */
const SIG = [['prep', 'Responsável pelo preenchimento (Impax)'], ['eng', 'Engenheiro responsável (Impax)'], ['fisc', 'Fiscalização']];
const sigLab = (r, k, t) => isF(r) && k === 'prep' ? 'Responsável pelo recebimento (Almoxarife / Qualidade)' : t;
function drawSigs() {
  $('#sigs').innerHTML = SIG.map(([k, t]) => { const s = R.sig[k]; t = sigLab(R, k, t);
    return `<div class="card" data-sg="${k}"><b style="font-size:14px">${t}</b>
      <label class="f" style="margin-top:6px">Nome<input type="text" data-sn value="${esc(s.nome)}"></label>
      <label class="f" style="margin-top:6px">Data<input type="date" data-sd value="${esc(s.data)}"></label>
      <div class="sigimg" style="margin-top:8px">${s.img ? `<img src="${s.img}" alt="Assinatura">` : 'Sem assinatura (assinar no papel)'}</div>
      <div class="row" style="margin-top:6px"><button class="btn s p" data-sa>Assinar na tela</button>${s.img ? '<button class="btn s" data-sc>Limpar</button>' : ''}</div></div>`; }).join('');
  $('#sigs').querySelectorAll('[data-sg]').forEach(c => { const k = c.dataset.sg;
    c.querySelector('[data-sn]').oninput = e => { R.sig[k].nome = e.target.value; save(); };
    c.querySelector('[data-sd]').oninput = e => { R.sig[k].data = e.target.value; save(); };
    c.querySelector('[data-sa]').onclick = () => signPad(k);
    const cl = c.querySelector('[data-sc]'); if (cl) cl.onclick = () => { R.sig[k].img = ''; save(); drawSigs(); }; });
}
function signPad(k) {
  const m = modal(`<h3>${sigLab(R, k, SIG.find(s => s[0] === k)[1])}</h3><p class="hint">Assine com o dedo dentro do quadro.</p><canvas class="pad" id="pad"></canvas>
    <div class="row" style="margin-top:10px"><button class="btn p" id="ok">Salvar assinatura</button><button class="btn" id="clr">Limpar</button><button class="btn" id="cn">Cancelar</button></div>`);
  const c = m.querySelector('#pad'), r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  c.width = r.width * dpr; c.height = r.height * dpr; const g = c.getContext('2d'); g.scale(dpr, dpr);
  g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b2a8a';
  let draw = false, used = false;
  const pt = e => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  c.onpointerdown = e => { draw = true; used = true; c.setPointerCapture(e.pointerId); const [x, y] = pt(e); g.beginPath(); g.moveTo(x, y); };
  c.onpointermove = e => { if (!draw) return; const [x, y] = pt(e); g.lineTo(x, y); g.stroke(); };
  c.onpointerup = c.onpointercancel = () => { draw = false; };
  m.querySelector('#clr').onclick = () => { g.clearRect(0, 0, c.width, c.height); used = false; };
  m.querySelector('#cn').onclick = closeModal;
  m.querySelector('#ok').onclick = () => { if (!used) { toast('Assine antes de salvar.'); return; }
    R.sig[k].img = sigSmall(c); if (!R.sig[k].data) R.sig[k].data = today(); save(true); closeModal(); drawSigs(); };
}

/* ---------- duplicar / excluir ---------- */
async function dup() {
  const f = formOf(R.code), num = await nextNum(obOf(R), R.code);
  const n = JSON.parse(JSON.stringify(R));
  if (isF(R)) { Object.assign(n, {id: uid(), ob: obOf(R), num, status: 'Rascunho', created: Date.now(), updated: Date.now(), ent: [], ncol: 0, cols: [], ct: [], res: f.items.map(() => []),
      sig: {prep: {nome: R.sig.prep.nome, data: '', img: ''}, eng: {nome: R.sig.eng.nome, data: '', img: ''}, fisc: {nome: R.sig.fisc.nome, data: '', img: ''}}, pdfAt: 0, pdfUrl: '', dirty: true, createdBy: CFG.user});
    await put('fis', n); syncSoon(); toast('Nova ficha do mesmo material (sem entregas, fotos e assinaturas).'); return edit(n.id); } Object.assign(n, {id: uid(), ob: obOf(R), num, status: 'Rascunho', created: Date.now(), updated: Date.now(),
    res: f.items.map(() => Array(NC).fill('')), iobs: f.items.map(() => ''), ct: Array(NC).fill(''), sig: {prep: {nome: R.sig.prep.nome, data: '', img: ''}, eng: {nome: R.sig.eng.nome, data: '', img: ''}, fisc: {nome: R.sig.fisc.nome, data: '', img: ''}}, inicio: today(), termino: '', dirty: true, createdBy: CFG.user});
  await put('fis', n); syncSoon(); toast('Ficha duplicada (sem marcações, fotos e assinaturas).'); edit(n.id);
}
function delFis() {
  const m = modal(`<h3>Excluir a ficha ${esc(R.num)}?</h3><p class="hint">As fotos dela também serão apagadas deste aparelho.</p><div class="row"><button class="btn d" id="yes">Excluir</button><button class="btn" id="no">Cancelar</button></div>`);
  m.querySelector('#no').onclick = closeModal;
  m.querySelector('#yes').onclick = async () => { for (const p of await photosOf(R.id)) await del('photos', p.id); await del('fis', R.id); await tomb('fis', R.id); closeModal(); toast('Ficha excluída.'); home(); };
}

/* ---------- PDF (gerado no aparelho) ---------- */
let LOGO = null;
async function makePdf(id) {
  const r = await get('fis', id), f = formOf(r.code); let ps = await photosOf(id);
  if (ps.some(p => !p.blob) && CFG.srv && navigator.onLine) { for (const p of ps) if (!p.blob) await fetchPhoto(p.id); ps = await photosOf(id); }
  const photos = [];
  for (const p of ps) { const bytes = p.blob ? new Uint8Array(await p.blob.arrayBuffer()) : null; photos.push(Object.assign({}, p, {blob: null, bytes, png: !!bytes && bytes[0] === 0x89})); }
  if (!LOGO) LOGO = new Uint8Array(await (await fetch('logo.png')).arrayBuffer());
  return new Blob([await buildFisPdf(r, f, photos, {logo: LOGO, ver: APP_VER})], {type: 'application/pdf'});
}
const pdfName = r => (r.num + ' – ' + (r.local || formOf(r.code).title)).replace(/[\\/:*?"<>|]/g, '-').slice(0, 90) + '.pdf';
async function downloadPdf() {
  const b = $('#pdfDl'); b.disabled = true; b.textContent = 'Gerando…';
  try { await save(true); const blob = await makePdf(R.id), u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = pdfName(R); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); toast('PDF gerado.'); }
  catch (e) { toast('Não consegui gerar o PDF: ' + (e.message || e)); }
  if (b.isConnected) { b.disabled = false; b.textContent = '📄 Baixar PDF'; }
}
function drawPdfSt() {
  const el = $('#pdfSt'); if (!el || !R) return;
  const when = R.pdfAt ? new Date(R.pdfAt).toLocaleString('pt-BR', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}) : '';
  el.innerHTML = R.pdfUrl ? `☁ <a href="${esc(R.pdfUrl)}" target="_blank" rel="noopener">Abrir o PDF no Drive</a> · versão de ${when}${(R.pdfAt || 0) < R.updated ? ' · <b>desatualizado</b>, ' + (R.status === 'Concluída' || R.pdfNow ? 'será gerado de novo' : 'toque em "Salvar PDF no Drive"') : ''}`
    : R.pdfNow ? '☁ PDF na fila para o Drive.' : '';
}

/* ---------- impressão no layout oficial ---------- */
const phLab = (r, f, p) => p.item < 0 ? '' : f.kind === 'fvm' ? (r.ent && r.ent[p.item] ? ' · Entrega ' + (p.item + 1) + (r.ent[p.item].nf ? ' – NF ' + r.ent[p.item].nf : '') : '')
  : (f.items[p.item] ? ' · Item ' + (p.item + 1) + ' – ' + f.items[p.item][0] : '');
function fvmPage(r, f, ps, head, sig) {
  const n = f.items.length, rows = Math.max(10, r.ent.length);
  const tr = Array.from({length: rows}, (_, j) => { const e = r.ent[j]; if (!e) return `<tr><td class="c">${j + 1}</td>${'<td></td>'.repeat(6)}${'<td class="st"></td>'.repeat(n)}<td></td><td></td><td></td></tr>`;
    return `<tr><td class="c">${j + 1}</td><td class="c">${esc(fmtD(e.data))}</td><td class="c">${esc(e.nf)}</td><td>${esc(e.forn)}</td><td class="c">${esc(e.lote)}</td><td>${esc(e.esp)}</td><td class="c">${esc(e.qtd)} ${esc(e.un)}</td>
      ${f.items.map((_, i) => `<td class="st">${esc(r.res[i][j] || '')}</td>`).join('')}<td class="c">${esc(e.cert)}</td><td class="c"><b>${esc(entSt(r, j))}</b></td><td class="ob">${esc(e.obs)}</td></tr>`; }).join('');
  const cw = 3.4;
  return `<section class="pg">${head}
    <table><colgroup><col style="width:55%"><col></colgroup><tr><td><b>OBRA:</b> ${esc(r.obra)}</td><td><b>MATERIAL:</b> ${esc(r.ativo || f.title)}</td></tr>
    <tr><td><b>LOCAL DE ARMAZENAMENTO / DESTINO:</b> ${esc(r.local)}</td><td><b>Nº:</b> ${esc(r.num)}${r.pit ? ' &nbsp;·&nbsp; <b>PIT:</b> ' + esc(r.pit) : ''}</td></tr>
    <tr><td colspan="2">Preencher com: <b>N/A</b> – Não se aplica | <b>A</b> – Aprovado | <b>R</b> – Reprovado | <b>AR</b> - Aprovado após reinspeção &nbsp;·&nbsp; Situação: <b>APROVADO</b> · <b>PARCIAL</b> · <b>REPROVADO</b></td></tr></table>
    <table class="fim"><colgroup><col style="width:3%"><col style="width:6.5%"><col style="width:6.5%"><col style="width:11%"><col style="width:8%"><col style="width:12%"><col style="width:7%">${('<col style="width:' + cw + '%">').repeat(n)}<col style="width:8%"><col style="width:8%"><col></colgroup>
    <tr><th rowspan="2">ITEM</th><th rowspan="2">DATA</th><th rowspan="2">NF</th><th rowspan="2">FORNECEDOR</th><th rowspan="2">LOTE / CORRIDA</th><th rowspan="2">ESPECIFICAÇÃO</th><th rowspan="2">QTD.</th>
      <th colspan="${n}">VERIFICAÇÕES (ver legenda)</th><th rowspan="2">CERTIFICADO / LAUDO</th><th rowspan="2">SITUAÇÃO</th><th rowspan="2">OBSERVAÇÃO</th></tr>
    <tr>${f.items.map((_, i) => `<th>${i + 1}</th>`).join('')}</tr>${tr}</table>
    <table class="fiml" style="margin-top:1.5mm"><colgroup><col style="width:4%"><col style="width:52%"><col style="width:18%"><col></colgroup>
    <tr><th>Nº</th><th>VERIFICAÇÃO</th><th>MÉTODO</th><th>CRITÉRIO DE ACEITAÇÃO</th></tr>
    ${f.items.map((it, i) => `<tr><td class="c">${i + 1}</td><td>${esc(it[0])}</td><td>${esc(it[1])}</td><td>${esc(it[2])}</td></tr>`).join('')}</table>
    <div class="blk"><table style="margin-top:1.5mm"><tr><td style="height:7mm;vertical-align:top"><b>Observação:</b> ${esc(r.obs)}${ps.length ? ` <i>(Relatório fotográfico anexo: ${ps.length} foto${ps.length > 1 ? 's' : ''})</i>` : ''} &nbsp; Material reprovado: identificar, segregar e devolver (IPX-SGQ-PO.03 – 4.2.3).</td></tr></table>
    <table class="sg" style="margin-top:1.5mm"><tr><th>RESPONSÁVEL PELO RECEBIMENTO (ALMOXARIFE / QUALIDADE)</th><th>ENGENHEIRO RESPONSÁVEL (IMPAX)</th><th>FISCALIZAÇÃO</th></tr>
    <tr><td>${sig('prep')}</td><td>${sig('eng')}</td><td>${sig('fisc')}</td></tr>
    <tr><td style="height:auto;text-align:left"><b>DATA:</b> ${esc(fmtD(r.sig.prep.data))}</td><td style="height:auto;text-align:left"><b>DATA:</b> ${esc(fmtD(r.sig.eng.data))}</td><td style="height:auto;text-align:left"><b>DATA:</b> ${esc(fmtD(r.sig.fisc.data))}</td></tr></table></div>
    <div class="rf"><span>${esc(r.num)} · ${esc(r.ativo || f.title)}</span><span>Página 1</span></div></section>`;
}
async function printFis(id) {
  await save(true);
  const r = await get('fis', id), f = formOf(r.code); let ps = await photosOf(id);
  if (ps.some(p => !p.blob)) { toast('Baixando fotos da equipe…'); for (const p of ps) if (!p.blob) await fetchPhoto(p.id); ps = await photosOf(id); }
  const miss = ps.filter(p => !p.blob).length; if (miss) toast(miss + ' foto(s) não baixaram (sem internet). Saem em branco.');
  const pu = ps.map(p => p.blob ? URL.createObjectURL(p.blob) : '');
  const fv = f.kind === 'fvm';
  const head = `<table class="hd"><colgroup><col style="width:22%"><col><col style="width:13%"></colgroup><tr>
    <td class="c"><img src="logo.png" alt="IMPAX"></td><td class="tt">${fv ? 'FICHA DE INSPEÇÃO DE MATERIAIS (FIM)' : 'FICHA DE INSPEÇÃO DE SERVIÇO (FIS)'}<br>${esc(f.title)}</td>
    <td class="cd">${fv ? `IPX-SGQ-FORM.03.3<br>Rev. ${f.rev}<br>${f.code}` : `${f.code}<br>Rev. ${f.rev}<br>Data: ${f.data}`}</td></tr></table>`;
  const ncols = NC, cw = 5.3;
  const rowsHtml = f.items.map((it, i) => `<tr><td>${esc(it[0])}</td><td class="c">${esc(it[1])}</td><td class="c">${esc(it[2])}</td>
    ${Array.from({length: ncols}, (_, j) => `<td class="st">${esc(j < r.ncol ? r.res[i][j] : '')}</td>`).join('')}<td class="ob">${esc(r.iobs[i])}</td></tr>`).join('');
  const sig = k => { const s = r.sig[k]; return `${s.img ? `<img src="${s.img}" alt="">` : ''}${esc(s.nome)}`; };
  const page1 = fv ? fvmPage(r, f, ps, head, sig) : `<section class="pg">${head}
    <table><colgroup><col style="width:55%"><col></colgroup><tr><td><b>OBRA:</b> ${esc(r.obra)}</td><td><b>ATIVO:</b> ${esc(r.ativo)}${r.li ? ` &nbsp;·&nbsp; <b>Inspeção em:</b> ${esc(r.li)}${r.fab ? ' – ' + esc(r.fab) : ''}` : ''}</td></tr>
    <tr><td colspan="2">Preencher com: <b>N/A</b> – Não se aplica | <b>A</b> – Aprovado | <b>R</b> – Reprovado | <b>AR</b> - Aprovado após reinspeção &nbsp;&nbsp;·&nbsp;&nbsp; <b>Nº:</b> ${esc(r.num)}${r.pit ? ' &nbsp;·&nbsp; <b>PIT:</b> ' + esc(r.pit) : ''}</td></tr></table>
    <table><colgroup><col style="width:28%"><col style="width:9.5%"><col style="width:6.5%">${Array.from({length: ncols}, () => `<col style="width:${cw}%">`).join('')}<col></colgroup>
    <tr><th rowspan="3">Descrição da fase do serviço</th><th rowspan="3">Método de inspeção</th><th rowspan="3"><span class="vt">Tolerância</span></th>
      <td colspan="3" style="text-align:left"><b>Início:</b> ${esc(fmtD(r.inicio))}</td><td colspan="${ncols - 3}" style="text-align:left"><b>Término:</b> ${esc(fmtD(r.termino))}</td><th rowspan="3">Observação</th></tr>
    <tr><td colspan="${ncols}" style="text-align:left"><b>Local:</b> ${esc(r.local)}</td></tr>
    <tr>${Array.from({length: ncols}, (_, j) => `<td class="c" style="font-size:7pt">${esc(j < r.ncol ? colTxt(r, j) : '')}</td>`).join('')}</tr>
    ${rowsHtml}</table>
    <div class="blk"><table style="margin-top:1.5mm"><tr><td style="height:9mm;vertical-align:top"><b>Observação:</b> ${esc(r.obs)}${ps.length ? ` <i>(Relatório fotográfico anexo: ${ps.length} foto${ps.length > 1 ? 's' : ''})</i>` : ''}</td></tr></table>
    <table class="sg" style="margin-top:1.5mm"><tr><th>RESPONSÁVEL PELO PREENCHIMENTO (IMPAX)</th><th>ENGENHEIRO RESPONSÁVEL (IMPAX)</th><th>FISCALIZAÇÃO</th></tr>
    <tr><td>${sig('prep')}</td><td>${sig('eng')}</td><td>${sig('fisc')}</td></tr>
    <tr><td style="height:auto;text-align:left"><b>DATA:</b> ${esc(fmtD(r.sig.prep.data))}</td><td style="height:auto;text-align:left"><b>DATA:</b> ${esc(fmtD(r.sig.eng.data))}</td><td style="height:auto;text-align:left"><b>DATA:</b> ${esc(fmtD(r.sig.fisc.data))}</td></tr></table></div>
    <div class="rf"><span>${esc(r.num)} · ${esc(r.local)}</span><span>Página 1</span></div></section>`;
  let pages = '';
  for (let k = 0; k < ps.length; k += 4) {
    const grp = ps.slice(k, k + 4);
    pages += `<section class="pg">${head}
      <table><tr><td><b>RELATÓRIO FOTOGRÁFICO</b> · ${fv ? 'FIM' : 'FIS'} nº ${esc(r.num)} · ${esc(r.ativo)} · ${esc(r.local)}</td></tr></table>
      <div class="ph2">${grp.map((p, j) => { const n = k + j + 1, d = new Date(p.ts);
        return `<figure><img src="${pu[k + j]}" alt=""><figcaption><b>Foto ${n}</b>${esc(phLab(r, f, p))}${p.caption ? '<br>' + esc(p.caption) : ''}<br>${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'})}</figcaption></figure>`; }).join('')}</div>
      <div class="rf"><span>${esc(r.num)} · ${esc(r.local)}</span><span>Página ${2 + k / 4}</span></div></section>`;
  }
  const P = $('#print'); P.innerHTML = page1 + pages;
  await Promise.all([...P.querySelectorAll('img')].map(im => im.complete ? 0 : new Promise(res => { im.onload = im.onerror = res; })));
  const done = () => { P.innerHTML = ''; pu.forEach(u => URL.revokeObjectURL(u)); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  try { window.print(); } catch (e) { toast('Este navegador não deixou imprimir.'); }
}

/* ---------- configurações e backup ---------- */
let cOb = '';
async function settings() {
  curView = 'cfg'; if (!cOb) cOb = CFG.ob || 'acesso';
  bar('Configurações', 'Padrões e backup', home);
  view.innerHTML = `
  <section class="sec"><h3>Padrões das novas fichas</h3>
    <div class="grid2"><label class="f">Responsável pelo preenchimento (você)<input type="text" id="cPrep" value="${esc(CFG.prep)}"></label>
      <label class="f">Padrões da obra<select id="cOb">${OBRAS.map(o => `<option value="${o.id}" ${cOb === o.id ? 'selected' : ''}>${esc(o.nome)}</option>`).join('')}</select></label></div>
    <div class="grid2" style="margin-top:8px">
      <label class="f">Obra (texto da FIS)<input type="text" id="cObra" value="${esc(obDef(cOb, 'obra'))}"></label>
      <label class="f">Ativo padrão<input type="text" id="cAtivo" value="${esc(obDef(cOb, 'ativo'))}"></label>
      <label class="f">Engenheiro responsável<input type="text" id="cEng" value="${esc(obDef(cOb, 'eng'))}"></label>
      <label class="f">Fiscalização (Vale)<input type="text" id="cFisc" value="${esc(obDef(cOb, 'fisc'))}"></label>
    </div><button class="btn p" id="cSave" style="margin-top:10px">Salvar padrões</button>
    <p class="hint">Cada obra tem seu engenheiro e fiscal. Troque a obra acima para editar os padrões dela.</p></section>
  <section class="sec"><h3>Sincronização com a equipe (Google)</h3>
    <p class="hint">Jeito mais fácil: abra o <b>link de acesso</b> que alguém da equipe mandou (WhatsApp/e-mail) ou cole ele aqui. O app preenche endereço e chave sozinho; você só põe o seu nome. Depois de conectado, o aparelho guarda tudo.</p>
    <label class="f">Link de acesso<input type="text" id="sAcc" placeholder="Cole aqui o link https://wgnrsrf.github.io/ipxfis/#acesso=…" autocomplete="off"></label>
    <details class="pd" style="margin-top:8px"><summary><b>Endereço e chave</b> <small>preenchidos pelo link; chave ED- = preencher, LE- = só ver</small></summary>
    <div class="grid2">
      <label class="f">Endereço do servidor<input type="text" id="sSrv" value="${esc(pendAcc ? pendAcc.s : CFG.srv)}" placeholder="https://script.google.com/macros/s/…/exec"></label>
      <label class="f">Chave<input type="text" id="sKey" value="${esc(pendAcc ? pendAcc.k : CFG.key)}" placeholder="ED-XXXXXXXX ou LE-XXXXXXXX"></label>
    </div></details>
    <label class="f" style="margin-top:8px">Seu nome (aparece no histórico)<input type="text" id="sUser" value="${esc(CFG.user || CFG.prep)}"></label>
    <div class="row" style="margin-top:10px"><button class="btn p" id="sGo">Conectar e sincronizar</button><button class="btn" id="sOff">Desconectar</button></div>
    ${CFG.srv && CFG.role !== 'view' ? `<div class="row" style="margin-top:10px"><button class="btn" id="shEd">📲 Link para quem preenche</button><button class="btn" id="shLe">👁 Link só leitura</button></div>
    <p class="hint">Mande o link pelo WhatsApp só para a equipe: quem tem o link entra no sistema.</p>` : ''}
    <p class="hint" id="sInfo">${pendAcc ? 'Link de acesso recebido. Confira o seu nome e toque em <b>Conectar e sincronizar</b>.' : CFG.srv ? 'Conectado como ' + (CFG.role === 'view' ? 'leitura' : 'edição') + (CFG.lastSync ? ' · última sincronização ' + new Date(CFG.lastSync).toLocaleString('pt-BR') : '') : 'Não conectado: as fichas ficam só neste aparelho.'}</p></section>
  <section class="sec"><h3>Backup</h3>
    <p class="hint">Tudo fica guardado só neste aparelho. Faça backup com frequência e guarde o arquivo no computador ou no SharePoint.</p>
    <div class="row"><button class="btn k" id="bExp">Exportar backup (.json)</button><label class="btn">Importar backup<input type="file" accept=".json,application/json" id="bImp" hidden></label></div>
    <p class="hint" id="bInfo"></p></section>
  <section class="sec"><h3>Instalar no celular</h3>
    <p class="hint">Android (Chrome): menu ⋮ → "Instalar app" ou "Adicionar à tela inicial". iPhone (Safari): botão Compartilhar → "Adicionar à Tela de Início". Depois de instalado e aberto uma vez com internet, funciona offline.</p>
    <p class="hint">IPX FIS v${APP_VER} · ${FORMS.length} modelos IPX-SGQ-PO.04 · PITs ${OBRAS.map(o => o.pits.map(p => p.doc).join(', ')).join(', ')} · by WGNR</p></section>`;
  $('#cOb').onchange = e => { cOb = e.target.value; settings(); };
  $('#cSave').onclick = async () => { CFG.prep = $('#cPrep').value; CFG.obs = CFG.obs || {};
    CFG.obs[cOb] = {obra: $('#cObra').value, ativo: $('#cAtivo').value, eng: $('#cEng').value, fisc: $('#cFisc').value}; await saveCfg(); toast('Padrões de ' + (CURTO[cOb] || cOb) + ' salvos.'); };
  const fl = await getAll('fis'), pl = await getAll('photos');
  $('#bInfo').textContent = `${fl.length} fichas e ${pl.length} fotos neste aparelho.`;
  $('#sGo').onclick = async () => {
    const srv = $('#sSrv').value.trim(), key = $('#sKey').value.trim(), user = $('#sUser').value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(srv) && !/^http:\/\/localhost:/.test(srv)) { $('#sInfo').textContent = 'Endereço inválido: precisa ser o link do App da Web (script.google.com …/exec).'; return; }
    if (!key || !user) { $('#sInfo').textContent = 'Preencha a chave e o seu nome.'; return; }
    $('#sInfo').textContent = 'Testando…'; const old = {srv: CFG.srv, key: CFG.key, user: CFG.user};
    Object.assign(CFG, {srv, key, user});
    try { const j = await api('ping', {}); if (old.srv !== srv || old.key !== key) CFG.lastPull = 0; CFG.role = j.role; pendAcc = null; await saveCfg();
      $('#sInfo').textContent = 'Conectado (' + (j.role === 'view' ? 'somente leitura' : 'edição') + '). Sincronizando…'; await sync(); $('#sInfo').textContent = lastErr ? 'Erro: ' + lastErr : 'Tudo sincronizado.'; }
    catch (e) { Object.assign(CFG, old); $('#sInfo').textContent = 'Não conectou: ' + (e.message || e); }
  };
  const accIn = () => { const j = parseAcc($('#sAcc').value); if (!j) return; $('#sSrv').value = j.s; $('#sKey').value = j.k; $('#sInfo').innerHTML = 'Link reconhecido. Confira o seu nome e toque em <b>Conectar e sincronizar</b>.'; };
  $('#sAcc').oninput = accIn; $('#sAcc').onpaste = () => setTimeout(accIn, 0);
  const share = async ro => { try { const j = await api('keys', {}); const key = ro ? j.view : j.edit, url = accLink(CFG.srv, key);
      const msg = `IPX FIS (Qualidade Impax) – acesso ${ro ? 'SÓ LEITURA' : 'para PREENCHER'}:\n${url}\n\nAbra o link no celular, coloque seu nome e toque em "Conectar e sincronizar". Depois instale: menu › Adicionar à tela inicial.`;
      modal(`<h3>${ro ? 'Link só leitura' : 'Link para quem preenche'}</h3><p class="hint">Envie só para a equipe.</p><textarea id="lnk" rows="4" style="width:100%" readonly>${esc(url)}</textarea>
        <div class="row" style="margin-top:10px"><a class="btn p" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Enviar pelo WhatsApp</a><button class="btn" id="cp">Copiar</button><button class="btn" id="cn">Fechar</button></div>`);
      $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(msg); toast('Copiado.'); } catch (e) { $('#lnk').select(); toast('Selecione e copie.'); } };
      $('#cn').onclick = closeModal;
    } catch (e) { toast('Não consegui gerar o link: ' + (e.message || e) + ' (atualize o Code.gs).'); } };
  if ($('#shEd')) { $('#shEd').onclick = () => share(false); $('#shLe').onclick = () => share(true); }
  $('#sOff').onclick = async () => { Object.assign(CFG, {srv: '', key: '', role: '', lastPull: 0}); await saveCfg(); showSync(); settings(); };
  $('#bExp').onclick = exportAll; $('#bImp').onchange = e => importAll(e.target.files[0]);
}
/* assinatura em tamanho de impressão (máx. 480 px): fica leve para a planilha e para o PDF */
function sigSmall(src) {
  const w = src.width, h = src.height, k = Math.min(1, 480 / w), o = document.createElement('canvas');
  o.width = Math.round(w * k); o.height = Math.round(h * k); o.getContext('2d').drawImage(src, 0, 0, o.width, o.height);
  return o.toDataURL('image/png');
}
const sigFix = img => new Promise(res => { if (!img || img.length < 20000) return res(img); const im = new Image();
  im.onload = () => { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); res(sigSmall(c)); };
  im.onerror = () => res(img); im.src = img; });
/* ---------- link de acesso (endereço + chave num link só) ---------- */
const APP_URL = /github\.io/.test(location.host) ? location.origin + location.pathname : 'https://wgnrsrf.github.io/ipxfis/';
const accLink = (srv, key) => APP_URL + '#acesso=' + btoa(unescape(encodeURIComponent(JSON.stringify({s: srv, k: key})))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function parseAcc(txt) { const m = String(txt || '').match(/acesso=([A-Za-z0-9_-]+)/); if (!m) return null;
  try { const j = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))); return j.s && j.k ? j : null; } catch (e) { return null; } }
let pendAcc = null;
const b64 = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
async function exportAll() {
  toast('Gerando backup…');
  const fis = await getAll('fis'), photos = await getAll('photos');
  const out = {app: 'fis-impax', v: 1, at: new Date().toISOString(), cfg: CFG, fis, photos: await Promise.all(photos.filter(p => p.blob).map(async p => ({...p, blob: await b64(p.blob)})))};
  const blob = new Blob([JSON.stringify(out)], {type: 'application/json'}), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `backup_FIS_${today()}.json`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function importAll(file) {
  if (!file) return;
  try {
    const d = JSON.parse(await file.text()); if (d.app !== 'fis-impax') throw 0;
    for (const f of d.fis) await put('fis', f);
    for (const p of d.photos) { const blob = await (await fetch(p.blob)).blob(); await put('photos', {...p, blob}); }
    for (const [k, v] of Object.entries(d.cfg.seq || {})) CFG.seq[k] = Math.max(CFG.seq[k] || 0, v); await saveCfg();
    toast(`Importado: ${d.fis.length} fichas e ${d.photos.length} fotos.`); settings();
  } catch (e) { toast('Arquivo de backup inválido.'); }
}


/* ---------- sincronização com o Google (Apps Script) ---------- */
let barSub = '', syncing = false, syncT, lastErr = '';
async function tomb(kind, id) { const t = (await get('kv', 'tomb')) || {fis: [], photos: []}; if (!t[kind].includes(id)) t[kind].push(id); await put('kv', t, 'tomb'); syncSoon(); }
const syncSoon = () => { clearTimeout(syncT); syncT = setTimeout(sync, 4000); };
async function pending() { const f = (await getAll('fis')).filter(x => x.dirty).length, p = (await getAll('photos')).filter(x => !x.up || x.metaDirty).length, t = (await get('kv', 'tomb')) || {fis: [], photos: []}; return f + p + t.fis.length + t.photos.length; }
async function showSync() {
  const s = $('#barSub'); if (!CFG.srv) { s.textContent = barSub; return; }
  const n = await pending().catch(() => 0);
  const st = syncing ? '☁ sincronizando…' : !navigator.onLine ? `Offline${n ? ' · ' + n + ' pendente(s)' : ''}` : lastErr ? '⚠ ' + lastErr : n ? `☁ ${n} pendente(s)` : CFG.lastSync ? '☁ sincronizado ' + new Date(CFG.lastSync).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'}) : '☁ aguardando';
  s.textContent = (barSub ? barSub + ' · ' : '') + st + (RO() ? ' · somente leitura' : '');
}
async function api(action, data) {
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 60000);
  try {
    const r = await fetch(CFG.srv, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify(Object.assign({action, key: CFG.key, user: CFG.user}, data)), signal: ctl.signal, redirect: 'follow'});
    const j = await r.json(); if (!j.ok) throw new Error(j.error || 'Erro no servidor'); return j;
  } finally { clearTimeout(to); }
}
async function fetchPhoto(id) {
  const p = await get('photos', id); if (!p) return null; if (p.blob) return p.blob; if (!CFG.srv || !navigator.onLine) return null;
  try { const j = await api('photo_get', {id}); const blob = await (await fetch(j.data)).blob(); p.blob = blob; await put('photos', p); return blob; } catch (e) { return null; }
}
async function sync() {
  if (!CFG.srv || !CFG.key || syncing || !navigator.onLine) { showSync(); return; }
  syncing = true; lastErr = ''; showSync();
  try {
    if (!RO()) {
      const t = (await get('kv', 'tomb')) || {fis: [], photos: []};
      for (const id of [...t.photos]) { await api('photo_del', {id}); t.photos.splice(t.photos.indexOf(id), 1); await put('kv', t, 'tomb'); }
      for (const id of [...t.fis]) { await api('del', {id}); t.fis.splice(t.fis.indexOf(id), 1); await put('kv', t, 'tomb'); }
      for (const f of (await getAll('fis')).filter(x => x.dirty)) {
        const fm = formOf(f.code) || {title: '', items: []}, u = f.updated;
        for (const k of ['prep', 'eng', 'fisc']) if (f.sig && f.sig[k] && f.sig[k].img && f.sig[k].img.length >= 20000) { f.sig[k].img = await sigFix(f.sig[k].img); await put('fis', f); }
        const {dirty, pdfNow, ...clean} = f;
        await api('upsert', {fis: Object.assign({}, clean, {ob: obOf(f), obraNome: OB(obOf(f)).nome, title: fm.title, items: fm.items, createdBy: f.createdBy || CFG.user})});
        const cur = await get('fis', f.id); if (cur && cur.updated === u) { cur.dirty = false; await put('fis', cur); }
      }
      for (const p of (await getAll('photos')).filter(x => !x.up && x.blob)) {
        if ((await get('fis', p.fisId) || {}).dirty) continue;
        const j = await api('photo_up', {photo: {id: p.id, fisId: p.fisId, item: p.item, caption: p.caption, ts: p.ts, ord: p.ord, data: await b64(p.blob)}});
        const cur = await get('photos', p.id); if (cur) { cur.up = true; cur.driveId = j.driveId; cur.metaDirty = false; await put('photos', cur); }
      }
      for (const p of (await getAll('photos')).filter(x => x.up && x.metaDirty)) {
        await api('photo_meta', {photo: {id: p.id, item: p.item, caption: p.caption, ord: p.ord}});
        const cur = await get('photos', p.id); if (cur) { cur.metaDirty = false; await put('photos', cur); }
      }
      /* PDF no Drive: ficha concluída (ou pedida) que mudou desde o último PDF; espera 30 s sem edição */
      for (const f of (await getAll('fis')).filter(x => !x.dirty && !x.deleted && (x.pdfAt || 0) < x.updated && (x.pdfNow || (x.status === 'Concluída' && Date.now() - x.updated > 30000)))) {
        if ((await photosOf(f.id)).some(p => p.blob && !p.up)) continue;
        try { const blob = await makePdf(f.id);
          const j = await api('pdf_up', {id: f.id, at: f.updated, name: pdfName(f), data: await b64(blob)});
          const cur = await get('fis', f.id);
          if (cur) { cur.pdfAt = f.updated; cur.pdfUrl = j.url; cur.pdfNow = false; if (j.srv) cur.srv = j.srv; await put('fis', cur); }
          if (R && R.id === f.id) { R.pdfAt = f.updated; R.pdfUrl = j.url; R.pdfNow = false; if (j.srv) R.srv = j.srv; drawPdfSt(); }
        } catch (e) { lastErr = 'PDF ' + f.num + ': ' + (e.message || e); }
      }
    }
    const j = await api('list', {since: Math.max(0, (CFG.lastPull || 0) - 120000)});
    let changed = 0;
    for (const rf of j.fis) {
      const lf = await get('fis', rf.id);
      if (lf && lf.dirty && lf.updated > rf.updated) continue;
      if (rf.deleted) { if (lf) { for (const p of await photosOf(rf.id)) await del('photos', p.id); await del('fis', rf.id); changed++; } continue; }
      if (!lf || rf.updated > lf.updated || (rf.srv || 0) > (lf.srv || 0)) {
        const {items, title, obraNome, ...keep} = rf; keep.dirty = false;
        if (R && R.id === rf.id && document.activeElement && view.contains(document.activeElement)) continue;
        await put('fis', keep); changed++;
      }
    }
    for (const rp of j.photos) {
      const lp = await get('photos', rp.id);
      if (rp.deleted) { if (lp) { await del('photos', rp.id); changed++; } continue; }
      if (!lp) { await put('photos', {id: rp.id, fisId: rp.fisId, item: rp.item, caption: rp.caption, ts: rp.ts, ord: rp.ord, driveId: rp.driveId, blob: null, up: true}); changed++; }
      else if (!lp.metaDirty && (lp.caption !== rp.caption || lp.item !== rp.item)) { lp.caption = rp.caption; lp.item = rp.item; await put('photos', lp); changed++; }
    }
    CFG.lastPull = j.now; CFG.lastSync = Date.now(); await saveCfg();
    if (changed && onList()) refresh();
  } catch (e) { lastErr = /Failed to fetch|abort/i.test(String(e)) ? 'sem conexão com o servidor' : String(e.message || e); }
  syncing = false; showSync();
}
let curView = 'home';
const onList = () => curView === 'home' || curView === 'dash';
const refresh = () => curView === 'dash' ? dash() : home();
window.addEventListener('online', () => sync());
window.addEventListener('offline', () => showSync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(() => { if (!document.hidden) sync(); }, 120000);

/* ---------- início ---------- */
$('#cfgBtn').onclick = settings;
(async () => {
  pendAcc = parseAcc(location.hash); if (pendAcc) history.replaceState(null, '', location.pathname + location.search);
  ['verTop', 'verFt'].forEach(id => { const e = document.getElementById(id); if (e) e.textContent = 'v' + APP_VER; });
  try { DB = await open(); const c = await get('kv', 'cfg');
    if (c) { CFG = Object.assign(CFG, c);
      if (c.ob === undefined) { /* migração da versão de 1 obra: o que existia é do Acesso KM 180 */
        CFG.ob = 'acesso'; CFG.obs = {acesso: {obra: c.obra || '', ativo: c.ativo || '', eng: c.eng || '', fisc: c.fisc || ''}}; Object.assign(CFG, {obra: '', ativo: '', eng: '', fisc: ''});
        for (const f of await getAll('fis')) if (!f.ob) { f.ob = 'acesso'; await put('fis', f); } }
      await saveCfg(); }
    else await saveCfg(); }
  catch (e) { view.innerHTML = '<p class="empty">Este navegador bloqueou o armazenamento local. Abra pelo Chrome ou Safari, fora da navegação anônima.</p>'; return; }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  if (pendAcc) settings(); else home(); sync();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
