/**
 * IPX FIS – servidor (Google Apps Script + Planilha + Drive). by WGNR
 *
 * COMO INSTALAR (uma vez):
 * 1. Com a conta Google da OBRA/EMPRESA, crie uma Planilha nova: "IPX FIS – Base".
 * 2. Menu Extensões › Apps Script. Apague o conteúdo e cole este arquivo inteiro. Salve.
 * 3. Escolha a função "setup" na barra de cima e clique em Executar. Autorize.
 *    Abra "Registro de execução": aparecem a CHAVE DE EDIÇÃO e a CHAVE DE LEITURA.
 * 4. Implantar › Nova implantação › tipo "App da Web":
 *      Executar como: Eu   |   Quem pode acessar: Qualquer pessoa
 *    Copie o endereço que termina em /exec.
 * 5. No app IPX FIS (⚙ Configurações › Sincronização) cole o endereço, a chave e seu nome.
 *
 * A planilha e a pasta do Drive ficam privadas na sua conta: o app só entra com a chave.
 *
 * ATUALIZAÇÃO (versão 3 obras): cole este arquivo por cima do antigo, execute "setup" de novo
 * (só acrescenta as colunas novas; as chaves não mudam) e em Implantar › Gerenciar implantações
 * edite a implantação atual › Versão: Nova versão. O endereço /exec continua o mesmo.
 */

const SHEETS = {
  FIS: ['ID', 'Nº', 'Modelo', 'Título', 'Obra', 'Ativo', 'Local', 'PIT', 'Início', 'Término', 'Situação', 'Colunas',
        'A', 'R', 'N/A', 'AR', 'Reprovação aberta', 'Fotos', 'Preenchimento', 'Engenheiro', 'Fiscalização', 'Data fiscal',
        'Criado por', 'Atualizado por', 'Criado em', 'Atualizado em', 'Pasta Drive', 'Excluída', 'JSON', 'Obra (PIT)', 'Local de inspeção', 'Fabricante', 'PDF no Drive', 'PDF gerado em', 'JSON 2', 'JSON 3', 'JSON 4', 'JSON 5', 'JSON 6', 'JSON 7', 'JSON 8', 'JSON 9', 'JSON 10'],
  ITENS: ['ID ficha', 'Nº', 'Modelo', 'Local', 'Item', 'Descrição', 'Método', 'Tolerância', 'Coluna', 'Nome da coluna', 'Resultado', 'Observação do item', 'Atualizado em', 'Obra (PIT)'],
  FOTOS: ['ID foto', 'ID ficha', 'Nº', 'Item', 'Legenda', 'Data da foto', 'Enviada por', 'Enviada em', 'Arquivo Drive', 'Excluída', 'Ordem'],
  LOG: ['Data/hora', 'Usuário', 'Ação', 'ID ficha', 'Nº', 'Detalhe']
};

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]).setFontWeight('bold').setBackground('#141416').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  });
  const def = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1) ss.deleteSheet(def);
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('EDIT_KEY')) p.setProperty('EDIT_KEY', 'ED-' + Utilities.getUuid().slice(0, 8).toUpperCase());
  if (!p.getProperty('VIEW_KEY')) p.setProperty('VIEW_KEY', 'LE-' + Utilities.getUuid().slice(0, 8).toUpperCase());
  if (!p.getProperty('FOLDER_ID')) p.setProperty('FOLDER_ID', DriveApp.createFolder('IPX FIS – Fotos').getId());
  Logger.log('CHAVE DE EDIÇÃO (técnicos): ' + p.getProperty('EDIT_KEY'));
  Logger.log('CHAVE DE LEITURA (só ver o painel): ' + p.getProperty('VIEW_KEY'));
  Logger.log('Pasta das fotos: ' + DriveApp.getFolderById(p.getProperty('FOLDER_ID')).getUrl());
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ok: true, app: 'ipxfis', msg: 'Servidor IPX FIS ativo.'})).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  let out;
  try {
    const b = JSON.parse(e.postData.contents);
    const p = PropertiesService.getScriptProperties();
    const role = b.key === p.getProperty('EDIT_KEY') ? 'edit' : b.key === p.getProperty('VIEW_KEY') ? 'view' : '';
    if (!role) throw new Error('Chave inválida.');
    const who = String(b.user || 'sem nome').slice(0, 60);
    const write = ['upsert', 'photo_up', 'photo_meta', 'photo_del', 'del', 'pdf_up'];
    if (write.indexOf(b.action) >= 0 && role !== 'edit') throw new Error('Esta chave é só de leitura.');
    if (b.action === 'ping') out = {ok: true, role};
    else if (b.action === 'keys') { if (role !== 'edit') throw new Error('Só quem tem chave de edição pode gerar links.'); out = {ok: true, edit: p.getProperty('EDIT_KEY'), view: p.getProperty('VIEW_KEY')}; }
    else if (b.action === 'list') out = list_(b.since || 0);
    else if (b.action === 'photo_get') out = photoGet_(b.id);
    else {
      const lock = LockService.getScriptLock(); lock.waitLock(25000);
      try {
        if (b.action === 'upsert') out = upsert_(b.fis, who);
        else if (b.action === 'photo_up') out = photoUp_(b.photo, who);
        else if (b.action === 'photo_meta') out = photoMeta_(b.photo, who);
        else if (b.action === 'photo_del') out = photoDel_(b.id, who);
        else if (b.action === 'del') out = del_(b.id, who);
        else if (b.action === 'pdf_up') out = pdfUp_(b, who);
        else throw new Error('Ação desconhecida.');
      } finally { lock.releaseLock(); }
    }
  } catch (err) { out = {ok: false, error: String(err.message || err)}; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- helpers ---------- */
const sh_ = n => SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n);
function findRow_(sheet, id) {
  const f = sheet.getRange('A:A').createTextFinder(id).matchEntireCell(true).findNext();
  return f ? f.getRow() : 0;
}
const fmt_ = ms => ms ? Utilities.formatDate(new Date(ms), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm') : '';
const d_ = iso => iso ? iso.split('-').reverse().join('/') : '';
function log_(who, acao, f, det) { sh_('LOG').appendRow([new Date(), who, acao, f ? f.id : '', f ? f.num : '', det || '']); }
function folderFor_(f) {
  const root = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER_ID'));
  const sub = (n, parent) => { const it = parent.getFoldersByName(n); return it.hasNext() ? it.next() : parent.createFolder(n); };
  const base = f.obraNome ? sub(f.obraNome, root) : root;
  return sub(f.num + ' – ' + (f.local || f.ativo || '').slice(0, 60), base);
}

/* ---------- JSON da ficha em várias células (limite do Sheets: 50.000 caracteres por célula) ---------- */
const JX = 35, JN = 9, JC = 45000;
function slim_(f) { const o = Object.assign({}, f); delete o.items; return o; }
function joinJson_(first, more) { return (first || '{}') + more.map(v => String(v || '')).filter(String).map(v => v.charAt(0) === '~' ? v.slice(1) : v).join(''); }
function readJson_(sh, row) { return JSON.parse(joinJson_(sh.getRange(row, 29).getValue(), sh.getRange(row, JX, 1, JN).getValues()[0])); }
function writeJson_(sh, row, f) {
  const s = JSON.stringify(slim_(f)), parts = [];
  for (let i = 0; i < s.length; i += JC) parts.push(s.slice(i, i + JC));
  if (parts.length > 1 + JN) throw new Error('Ficha grande demais para a planilha (' + Math.round(s.length / 1000) + ' mil caracteres).');
  sh.getRange(row, 29).setValue(parts[0]);
  sh.getRange(row, JX, 1, JN).setValues([Array.from({length: JN}, (_, i) => parts[i + 1] ? '~' + parts[i + 1] : '')]);
}

/* ---------- fichas ---------- */
function upsert_(f, who) {
  if (!f || !f.id) throw new Error('Ficha sem ID.');
  const sh = sh_('FIS'), row = findRow_(sh, f.id);
  let prev = null;
  if (row) { prev = readJson_(sh, row); if ((prev.updated || 0) > (f.updated || 0)) return {ok: true, skipped: true, fis: prev}; }
  const c = {A: 0, R: 0, 'N/A': 0, AR: 0}; let open = false;
  (f.res || []).forEach(r => { const s = r.slice(0, f.ncol); s.forEach(v => { if (c[v] != null) c[v]++; }); if (s.indexOf('R') >= 0 && s.indexOf('AR') < 0) open = true; });
  f.srv = Date.now();
  if (!f.createdBy) f.createdBy = prev && prev.createdBy || who;
  f.updatedBy = who;
  const nFotos = countPhotos_(f.id);
  const folder = row ? sh.getRange(row, 27).getValue() : folderFor_(f).getUrl();
  const vals = [f.id, f.num, f.code, f.title || '', f.obra, f.ativo, f.local, f.pit, d_(f.inicio), d_(f.termino), f.status, f.ncol,
    c.A, c.R, c['N/A'], c.AR, open ? 'Sim' : 'Não', nFotos, f.sig.prep.nome, f.sig.eng.nome, f.sig.fisc.nome, d_(f.sig.fisc.data),
    f.createdBy, who, fmt_(f.created), fmt_(f.updated), folder, f.deleted ? 'Sim' : '', '', f.obraNome || '', f.li || '', f.fab || ''];
  if (row) sh.getRange(row, 1, 1, vals.length).setValues([vals]); else sh.appendRow(vals);
  writeJson_(sh, row || sh.getLastRow(), f);
  writeItems_(f);
  log_(who, row ? 'Editou' : 'Criou', f, f.status);
  return {ok: true, srv: f.srv};
}
function writeItems_(f) {
  const sh = sh_('ITENS'), last = sh.getLastRow(), W = SHEETS.ITENS.length;
  let keep = last > 1 ? sh.getRange(2, 1, last - 1, W).getValues().filter(r => r[0] !== f.id) : [];
  const rows = [];
  (f.items || []).forEach((it, i) => { for (let j = 0; j < f.ncol; j++) { const v = (f.res[i] || [])[j];
    if (v) rows.push([f.id, f.num, f.code, f.local, i + 1, it[0], it[1], it[2], j + 1, [(f.ct || [])[j], f.cols[j]].filter(String).join(' · '), v, f.iobs[i] || '', fmt_(f.updated), f.obraNome || '']); } });
  if (f.deleted) rows.length = 0;
  keep = keep.concat(rows);
  if (last > 1) sh.getRange(2, 1, last - 1, W).clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, W).setValues(keep);
}
function del_(id, who) {
  const sh = sh_('FIS'), row = findRow_(sh, id); if (!row) return {ok: true};
  const f = readJson_(sh, row); f.deleted = true; f.updated = Date.now(); f.srv = Date.now();
  sh.getRange(row, 28).setValue('Sim'); writeJson_(sh, row, f); writeItems_(f); log_(who, 'Excluiu', f, '');
  return {ok: true};
}
function list_(since) {
  const sh = sh_('FIS'), last = sh.getLastRow(), fis = [];
  if (last > 1) sh.getRange(2, 29, last - 1, JX + JN - 29).getValues().forEach(r => { if (!r[0]) return;
    try { const f = JSON.parse(joinJson_(r[0], r.slice(JX - 29))); if ((f.srv || 0) > since) fis.push(f); } catch (e) {} });
  const ps = sh_('FOTOS'), pl = ps.getLastRow(), photos = [];
  if (pl > 1) ps.getRange(2, 1, pl - 1, 11).getValues().forEach(r => { const srv = r[7] ? new Date(r[7]).getTime() : 0;
    if (srv > since) photos.push({id: r[0], fisId: r[1], item: Number(r[3]) - 1, caption: r[4], ts: Number(r[5]) || 0, driveId: r[8], deleted: r[9] === 'Sim', ord: Number(r[10]) || 0, srv}); });
  return {ok: true, now: Date.now(), fis, photos};
}

/* ---------- fotos ---------- */
function countPhotos_(fisId) {
  const ps = sh_('FOTOS'), pl = ps.getLastRow(); if (pl < 2) return 0;
  return ps.getRange(2, 2, pl - 1, 9).getValues().filter(r => r[0] === fisId && r[8] !== 'Sim').length;
}
/* ---------- PDF da ficha (gerado no aparelho) ---------- */
function pdfUp_(b, who) {
  const sh = sh_('FIS'), row = findRow_(sh, b.id);
  if (!row) throw new Error('Envie a ficha antes do PDF.');
  const f = readJson_(sh, row);
  const folder = folderFor_(f);
  const name = String(b.name || (f.num + '.pdf')).replace(/[\\/:*?"<>|]/g, '-');
  const prev = folder.getFiles();
  while (prev.hasNext()) { const x = prev.next(); if (x.getMimeType() === 'application/pdf' && x.getName().indexOf(f.num) === 0) x.setTrashed(true); }
  const file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(String(b.data).split(',').pop()), 'application/pdf', name));
  f.pdfUrl = file.getUrl(); f.pdfAt = b.at || f.updated; f.srv = Date.now();
  writeJson_(sh, row, f);
  sh.getRange(row, 33, 1, 2).setValues([[f.pdfUrl, new Date()]]);
  log_(who, 'PDF salvo no Drive', f, name);
  return {ok: true, url: f.pdfUrl, srv: f.srv};
}
function photoUp_(p, who) {
  const ps = sh_('FOTOS'); if (findRow_(ps, p.id)) return photoMeta_(p, who);
  const fsh = sh_('FIS'), frow = findRow_(fsh, p.fisId);
  if (!frow) throw new Error('Envie a ficha antes das fotos.');
  const f = readJson_(fsh, frow);
  const blob = Utilities.newBlob(Utilities.base64Decode(p.data.split(',').pop()), 'image/jpeg', f.num + '_foto_' + p.id + '.jpg');
  const file = folderFor_(f).createFile(blob);
  ps.appendRow([p.id, p.fisId, f.num, p.item + 1, p.caption || '', p.ts || '', who, new Date(), file.getId(), '', p.ord || 0]);
  fsh.getRange(frow, 18).setValue(countPhotos_(p.fisId));
  log_(who, 'Foto enviada', f, p.caption || '');
  return {ok: true, driveId: file.getId()};
}
function photoMeta_(p, who) {
  const ps = sh_('FOTOS'), row = findRow_(ps, p.id); if (!row) return {ok: false, error: 'Foto não encontrada.'};
  ps.getRange(row, 4, 1, 2).setValues([[p.item + 1, p.caption || '']]); ps.getRange(row, 8).setValue(new Date()); ps.getRange(row, 11).setValue(p.ord || 0);
  return {ok: true};
}
function photoDel_(id, who) {
  const ps = sh_('FOTOS'), row = findRow_(ps, id); if (!row) return {ok: true};
  const fid = ps.getRange(row, 9).getValue(); try { DriveApp.getFileById(fid).setTrashed(true); } catch (e) {}
  ps.getRange(row, 8).setValue(new Date()); ps.getRange(row, 10).setValue('Sim');
  const fisId = ps.getRange(row, 2).getValue(), fsh = sh_('FIS'), frow = findRow_(fsh, fisId); if (frow) fsh.getRange(frow, 18).setValue(countPhotos_(fisId));
  log_(who, 'Foto excluída', {id: fisId, num: ps.getRange(row, 3).getValue()}, '');
  return {ok: true};
}
function photoGet_(id) {
  const ps = sh_('FOTOS'), row = findRow_(ps, id); if (!row) throw new Error('Foto não encontrada.');
  const file = DriveApp.getFileById(ps.getRange(row, 9).getValue());
  return {ok: true, data: 'data:image/jpeg;base64,' + Utilities.base64Encode(file.getBlob().getBytes())};
}
