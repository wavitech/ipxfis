/* IPX FIS – gera o PDF da FIS (mesmo layout da impressão) direto no aparelho, sem internet. by WGNR
   Usa pdf-lib (MIT, lib/pdf-lib.min.js). */
async function buildFisPdf(r, f, photos, opts) {
  const {PDFDocument, StandardFonts, rgb, degrees} = PDFLib;
  const MM = 72 / 25.4, PW = 297 * MM, PH = 210 * MM, M = 8 * MM, CW = PW - 2 * M;
  const doc = await PDFDocument.create();
  doc.setTitle('FIS ' + r.num); doc.setAuthor('Impax Construtora – Qualidade'); doc.setCreator('IPX FIS v' + (opts.ver || '') + ' · WGNR'); doc.setProducer('IPX FIS');
  const FR = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold);
  const K = rgb(0, 0, 0), G = rgb(.2, .2, .2), FV = f.kind === 'fvm', T1 = FV ? 'FICHA DE INSPEÇÃO DE MATERIAIS (FIM)' : 'FICHA DE INSPEÇÃO DE SERVIÇO (FIS)';
  const okc = new Map();
  const san = t => { t = String(t == null ? '' : t).replace(/\r/g, '').replace(/[≤]/g, '<=').replace(/[≥]/g, '>=').replace(/[→]/g, '->').replace(/[✓✔]/g, 'v').replace(/[≈]/g, '~').replace(/[\u00A0\u202F]/g, ' ');
    let o = ''; for (const ch of t) { if (ch === '\n') { o += ch; continue; } let ok = okc.get(ch); if (ok == null) { try { FR.encodeText(ch); ok = true; } catch (e) { ok = false; } okc.set(ch, ok); } o += ok ? ch : '?'; } return o; };
  const wrap = (t, font, sz, w) => { const out = [];
    for (const para of san(t).split('\n')) { let line = '';
      for (const word of para.split(/ +/)) { const tryL = line ? line + ' ' + word : word;
        if (font.widthOfTextAtSize(tryL, sz) <= w) { line = tryL; continue; }
        if (line) out.push(line);
        let wd = word; while (font.widthOfTextAtSize(wd, sz) > w && wd.length > 1) { let k = wd.length; while (k > 1 && font.widthOfTextAtSize(wd.slice(0, k), sz) > w) k--; out.push(wd.slice(0, k)); wd = wd.slice(k); }
        line = wd; }
      out.push(line); }
    return out; };
  let page, y; const pages = [];
  const newPage = () => { page = doc.addPage([PW, PH]); pages.push(page); y = M; };
  const box = (x, yy, w, h) => page.drawRectangle({x: M + x, y: PH - yy - h, width: w, height: h, borderColor: K, borderWidth: .6});
  /* texto em célula; segs = [[texto, negrito?], ...] numa linha corrida */
  const text = (x, yy, w, h, t, o = {}) => {
    const sz = o.sz || 7.6, font = o.b ? FB : FR, lh = sz * 1.18, padX = o.px != null ? o.px : 2.5, padY = 1.6;
    const lines = o.lines || wrap(t, font, sz, w - 2 * padX);
    const th = lines.length * lh; let ty = o.v === 'top' ? yy + padY : o.v === 'bottom' ? yy + h - padY - th : yy + (h - th) / 2;
    for (const ln of lines) { const lw = font.widthOfTextAtSize(ln, sz);
      const tx = o.a === 'c' ? x + (w - lw) / 2 : o.a === 'r' ? x + w - padX - lw : x + padX;
      page.drawText(ln, {x: M + tx, y: PH - ty - sz * .86, size: sz, font, color: o.col || K}); ty += lh; }
    return th + 2 * padY; };
  const hLines = (t, font, sz, w, px = 2.5) => wrap(t, font, sz, w - 2 * px).length * sz * 1.18 + 3.2;
  /* linha corrida com partes em negrito */
  const rich = (x, yy, w, h, segs, sz = 7.6) => {
    let cx = x + 2.5, cy = yy + (h - sz * 1.18) / 2;
    for (const [t, b] of segs) { const font = b ? FB : FR; for (const word of san(t).split(/(?<= )/)) { const ww = font.widthOfTextAtSize(word, sz);
      if (cx + ww > x + w - 2.5 && cx > x + 2.6) { cx = x + 2.5; cy += sz * 1.18; }
      page.drawText(word, {x: M + cx, y: PH - cy - sz * .86, size: sz, font, color: K}); cx += ww; } }
  };
  const richH = (w, segs, sz = 7.6) => { let cx = 0, n = 1; for (const [t, b] of segs) { const font = b ? FB : FR; for (const word of san(t).split(/(?<= )/)) { const ww = font.widthOfTextAtSize(word, sz); if (cx + ww > w - 5 && cx > 0) { cx = 0; n++; } cx += ww; } } return n * sz * 1.18 + 3.2; };

  const logo = opts.logo ? await doc.embedPng(opts.logo) : null;
  const header = () => {
    const w1 = CW * .22, w3 = CW * .13, w2 = CW - w1 - w3, h = 12 * MM;
    box(0, y, w1, h); box(w1, y, w2, h); box(w1 + w2, y, w3, h);
    if (logo) { const lh = 9 * MM, lw = logo.width / logo.height * lh; page.drawImage(logo, {x: M + (w1 - lw) / 2, y: PH - y - (h + lh) / 2, width: lw, height: lh}); }
    const tl = [...wrap(T1, FB, 11, w2 - 6), ...wrap(f.title, FB, 11, w2 - 6)];
    text(w1, y, w2, h, '', {b: 1, sz: tl.length > 2 ? 9.5 : 11, a: 'c', lines: tl.length > 2 ? [...wrap(T1, FB, 9.5, w2 - 6), ...wrap(f.title, FB, 9.5, w2 - 6)] : tl});
    text(w1 + w2, y, w3, h, '', {sz: 7.5, lines: FV ? ['IPX-SGQ-FORM.03.3', 'Rev. ' + f.rev, f.code] : [f.code, 'Rev. ' + f.rev, 'Data: ' + f.data]});
    y += h; };
  const footer = (pg, n, tot) => { const sz = 7; const L = san(r.num + ' · ' + (r.local || '')); pg.drawText(L, {x: M, y: M - 2 * MM - sz + 6, size: sz, font: FR, color: G});
    const R = 'Página ' + n + ' de ' + tot; pg.drawText(R, {x: PW - M - FR.widthOfTextAtSize(R, sz), y: M - 2 * MM - sz + 6, size: sz, font: FR, color: G}); };
  const BOTTOM = PH - M - 3 * MM; /* deixa espaço para o rodapé */

  /* ---------- página 1: a FIS ---------- */
  newPage(); header();
  const fmt = iso => iso ? String(iso).split('-').reverse().join('/') : '';
  if (FV) {
    const w1 = CW * .55, w2 = CW - w1, ln = (a, b) => { const h = Math.max(richH(w1, a), richH(w2, b), 4.2 * MM); box(0, y, w1, h); box(w1, y, w2, h); rich(0, y, w1, h, a); rich(w1, y, w2, h, b); y += h; };
    ln([['OBRA: ', 1], [r.obra || '', 0]], [['MATERIAL: ', 1], [r.ativo || f.title, 0]]);
    ln([['LOCAL DE ARMAZENAMENTO / DESTINO: ', 1], [r.local || '', 0]], [['Nº: ', 1], [r.num, 0], ...(r.pit ? [['   ·   PIT: ', 1], [r.pit, 0]] : [])]);
    const segL = [['Preencher com: ', 0], ['N/A', 1], [' – Não se aplica | ', 0], ['A', 1], [' – Aprovado | ', 0], ['R', 1], [' – Reprovado | ', 0], ['AR', 1], [' - Aprovado após reinspeção   ·   Situação: ', 0], ['APROVADO · PARCIAL · REPROVADO', 1]];
    const h2 = Math.max(richH(CW, segL), 4.2 * MM); box(0, y, CW, h2); rich(0, y, CW, h2, segL); y += h2;
    const n = f.items.length, fw = [.03, .065, .065, .11, .08, .12, .07].map(v => v * CW), ckw = .034 * CW, tail = [.08 * CW, .08 * CW];
    const cw2 = [...fw, ...Array(n).fill(ckw), ...tail]; cw2.push(CW - cw2.reduce((a, b) => a + b, 0));
    const X = i => cw2.slice(0, i).reduce((a, b) => a + b, 0), NF = fw.length;
    const TH = ['ITEM', 'DATA', 'NF', 'FORNECEDOR', 'LOTE / CORRIDA', 'ESPECIFICAÇÃO', 'QTD.'], TT = ['CERTIFICADO / LAUDO', 'SITUAÇÃO', 'OBSERVAÇÃO'];
    const thead = () => { const h1 = 4 * MM, h2 = 4 * MM, H = h1 + h2;
      TH.forEach((t, i) => { box(X(i), y, cw2[i], H); text(X(i), y, cw2[i], H, t, {b: 1, a: 'c', sz: 6.5, px: 1}); });
      box(X(NF), y, ckw * n, h1); text(X(NF), y, ckw * n, h1, 'VERIFICAÇÕES (ver legenda)', {b: 1, a: 'c', sz: 6.5, px: 1});
      for (let i = 0; i < n; i++) { box(X(NF + i), y + h1, ckw, h2); text(X(NF + i), y + h1, ckw, h2, String(i + 1), {b: 1, a: 'c', sz: 7}); }
      TT.forEach((t, k) => { const i = NF + n + k; box(X(i), y, cw2[i], H); text(X(i), y, cw2[i], H, t, {b: 1, a: 'c', sz: 6.5, px: 1}); });
      y += H; };
    thead();
    const rows = Math.max(10, (r.ent || []).length);
    for (let j = 0; j < rows; j++) {
      const e = (r.ent || [])[j];
      const st = e ? (e.st || ((r.res || []).some(x => x[j] === 'R') ? 'REPROVADO' : (r.res || []).some(x => !x[j]) ? 'PENDENTE' : 'APROVADO')) : '';
      const cells = e ? [String(j + 1), fmt(e.data), e.nf, e.forn, e.lote, e.esp, [e.qtd, e.un].filter(Boolean).join(' '), ...f.items.map((_, i) => r.res[i][j] || ''), e.cert, st, e.obs] : [String(j + 1), ...Array(6 + n + 3).fill('')];
      const h = Math.max(5.6 * MM, ...cells.map((c, i) => hLines(c, FR, 7, cw2[i], 1)));
      if (y + h > BOTTOM) { newPage(); header(); y += 1.5 * MM; thead(); }
      cells.forEach((c, i) => { box(X(i), y, cw2[i], h); const isCk = i >= NF && i < NF + n; text(X(i), y, cw2[i], h, c, {sz: 7, px: 1, a: (i === 3 || i === 5 || i === cw2.length - 1) ? 'l' : 'c', b: isCk || i === NF + n + 1}); });
      y += h;
    }
    y += 1.5 * MM;
    const lw = [.04 * CW, .52 * CW, .18 * CW]; lw.push(CW - lw.reduce((a, b) => a + b, 0)); const LX = i => lw.slice(0, i).reduce((a, b) => a + b, 0);
    const lrow = (cells, b) => { const h = Math.max(4 * MM, ...cells.map((c, i) => hLines(c, b ? FB : FR, 7, lw[i], 1.5))); if (y + h > BOTTOM) { newPage(); header(); y += 1.5 * MM; }
      cells.forEach((c, i) => { box(LX(i), y, lw[i], h); text(LX(i), y, lw[i], h, c, {sz: 7, b, px: 1.5, a: i === 0 ? 'c' : 'l'}); }); y += h; };
    lrow(['Nº', 'VERIFICAÇÃO', 'MÉTODO', 'CRITÉRIO DE ACEITAÇÃO'], 1);
    f.items.forEach((it, i) => lrow([String(i + 1), it[0], it[1], it[2]], 0));
  } else {
  { const w1 = CW * .55, w2 = CW - w1;
    const segA = [['ATIVO: ', 1], [r.ativo || '', 0]]; if (r.li) segA.push(['  ·  Inspeção em: ', 1], [r.li + (r.fab ? ' – ' + r.fab : ''), 0]);
    const segO = [['OBRA: ', 1], [r.obra || '', 0]];
    const h = Math.max(richH(w1, segO), richH(w2, segA), 4.2 * MM);
    box(0, y, w1, h); box(w1, y, w2, h); rich(0, y, w1, h, segO); rich(w1, y, w2, h, segA); y += h;
    const segL = [['Preencher com: ', 0], ['N/A', 1], [' – Não se aplica | ', 0], ['A', 1], [' – Aprovado | ', 0], ['R', 1], [' – Reprovado | ', 0], ['AR', 1], [' - Aprovado após reinspeção    ·    ', 0], ['Nº: ', 1], [r.num, 0]];
    if (r.pit) segL.push(['   ·   PIT: ', 1], [r.pit, 0]);
    const h2 = Math.max(richH(CW, segL), 4.2 * MM); box(0, y, CW, h2); rich(0, y, CW, h2, segL); y += h2; }
  const NCOL = 7, cw = [CW * .28, CW * .095, CW * .065, ...Array(NCOL).fill(CW * .053)]; cw.push(CW - cw.reduce((a, b) => a + b, 0));
  const cx = i => cw.slice(0, i).reduce((a, b) => a + b, 0);
  const colTxt = j => j < r.ncol ? [(r.ct || [])[j], r.cols[j]].filter(Boolean).join(' · ') : '';
  const tableHead = () => {
    const ha = 4.2 * MM, hb = 4.2 * MM, hc = Math.max(4.2 * MM, ...Array.from({length: NCOL}, (_, j) => hLines(colTxt(j), FR, 6.6, cw[3 + j], 1.5)));
    const H = ha + hb + hc, x0 = cx(3);
    box(0, y, cw[0], H); text(0, y, cw[0], H, 'Descrição da fase do serviço', {b: 1, a: 'c'});
    box(cx(1), y, cw[1], H); text(cx(1), y, cw[1], H, 'Método de inspeção', {b: 1, a: 'c'});
    box(cx(2), y, cw[2], H); { const t = 'Tolerância', sz = 7.5, tw = FB.widthOfTextAtSize(t, sz); page.drawText(t, {x: M + cx(2) + cw[2] / 2 + sz * .35, y: PH - y - H / 2 - tw / 2, size: sz, font: FB, rotate: degrees(90)}); }
    const w3 = cw[3] * 3, w4 = cw[3] * (NCOL - 3);
    box(x0, y, w3, ha); rich(x0, y, w3, ha, [['Início: ', 1], [fmt(r.inicio), 0]]);
    box(x0 + w3, y, w4, ha); rich(x0 + w3, y, w4, ha, [['Término: ', 1], [fmt(r.termino), 0]]);
    box(cx(3 + NCOL), y, cw[3 + NCOL], H); text(cx(3 + NCOL), y, cw[3 + NCOL], H, 'Observação', {b: 1, a: 'c'});
    box(x0, y + ha, cw[3] * NCOL, hb); rich(x0, y + ha, cw[3] * NCOL, hb, [['Local: ', 1], [r.local || '', 0]]);
    for (let j = 0; j < NCOL; j++) { box(cx(3 + j), y + ha + hb, cw[3 + j], hc); text(cx(3 + j), y + ha + hb, cw[3 + j], hc, colTxt(j), {sz: 6.6, a: 'c', px: 1.5}); }
    y += H; };
  tableHead();
  f.items.forEach((it, i) => {
    const h = Math.max(hLines(it[0], FR, 7.6, cw[0]), hLines(it[1], FR, 7.6, cw[1]), hLines(it[2], FR, 7.6, cw[2]), hLines(r.iobs[i], FR, 7.5, cw[3 + NCOL]), 4 * MM);
    if (y + h > BOTTOM) { newPage(); header(); y += 1.5 * MM; tableHead(); }
    box(0, y, cw[0], h); text(0, y, cw[0], h, it[0]);
    box(cx(1), y, cw[1], h); text(cx(1), y, cw[1], h, it[1], {a: 'c'});
    box(cx(2), y, cw[2], h); text(cx(2), y, cw[2], h, it[2], {a: 'c'});
    for (let j = 0; j < NCOL; j++) { box(cx(3 + j), y, cw[3 + j], h); text(cx(3 + j), y, cw[3 + j], h, j < r.ncol ? r.res[i][j] : '', {b: 1, a: 'c'}); }
    box(cx(3 + NCOL), y, cw[3 + NCOL], h); text(cx(3 + NCOL), y, cw[3 + NCOL], h, r.iobs[i], {sz: 7.5});
    y += h; });
  }
  /* observação + assinaturas (bloco inteiro) */
  const obsSeg = [['Observação: ', 1], [r.obs || '', 0]]; if (FV) obsSeg.push(['   Material reprovado: identificar, segregar e devolver (IPX-SGQ-PO.03 – 4.2.3).', 0]); if (photos.length) obsSeg.push([` (Relatório fotográfico anexo: ${photos.length} foto${photos.length > 1 ? 's' : ''})`, 0]);
  const hObs = Math.max(9 * MM, richH(CW, obsSeg)), hs1 = 4.2 * MM, hs2 = 15 * MM, hs3 = 4.2 * MM, blk = 1.5 * MM + hObs + 1.5 * MM + hs1 + hs2 + hs3;
  if (y + blk > BOTTOM) { newPage(); header(); }
  y += 1.5 * MM; box(0, y, CW, hObs); rich(0, y, CW, 4.2 * MM, obsSeg); y += hObs + 1.5 * MM;
  const sw = CW / 3, SG = [['prep', FV ? 'RESPONSÁVEL PELO RECEBIMENTO (ALMOX. / QUALIDADE)' : 'RESPONSÁVEL PELO PREENCHIMENTO (IMPAX)'], ['eng', 'ENGENHEIRO RESPONSÁVEL (IMPAX)'], ['fisc', 'FISCALIZAÇÃO']];
  for (let k = 0; k < 3; k++) { const [key, t] = SG[k], s = r.sig[key] || {}, x = k * sw;
    box(x, y, sw, hs1); text(x, y, sw, hs1, t, {b: 1, a: 'c'});
    box(x, y + hs1, sw, hs2);
    if (s.img && /^data:image\/png;base64,/.test(s.img)) { try { const im = await doc.embedPng(s.img); const mh = 10 * MM, mw = sw * .9, k2 = Math.min(mh / im.height, mw / im.width);
      page.drawImage(im, {x: M + x + (sw - im.width * k2) / 2, y: PH - (y + hs1 + 1 * MM + mh) + (mh - im.height * k2), width: im.width * k2, height: im.height * k2}); } catch (e) {} }
    text(x, y + hs1, sw, hs2, s.nome || '', {a: 'c', v: 'bottom'});
    box(x, y + hs1 + hs2, sw, hs3); rich(x, y + hs1 + hs2, sw, hs3, [['DATA: ', 1], [fmt(s.data), 0]]); }
  y += hs1 + hs2 + hs3;

  /* ---------- relatório fotográfico: 4 por página ---------- */
  for (let k = 0; k < photos.length; k += 4) {
    newPage(); header();
    const seg = [['RELATÓRIO FOTOGRÁFICO', 1], [(FV ? ' · FIM nº ' : ' · FIS nº ') + r.num + ' · ' + (r.ativo || '') + ' · ' + (r.local || ''), 0]];
    const h = Math.max(4.2 * MM, richH(CW, seg)); box(0, y, CW, h); rich(0, y, CW, h, seg); y += h + 3 * MM;
    const gw = (CW - 4 * MM) / 2, ih = 68 * MM, capH = 11 * MM, fh = 2 * MM + ih + 1.5 * MM + capH + 2 * MM;
    for (let j = 0; j < 4 && k + j < photos.length; j++) {
      const p = photos[k + j], x = (j % 2) * (gw + 4 * MM), yy = y + Math.floor(j / 2) * (fh + 4 * MM);
      box(x, yy, gw, fh);
      if (p.bytes) { try { const im = p.png ? await doc.embedPng(p.bytes) : await doc.embedJpg(p.bytes); const bw = gw - 4 * MM, s = Math.min(bw / im.width, ih / im.height);
        page.drawImage(im, {x: M + x + 2 * MM + (bw - im.width * s) / 2, y: PH - (yy + 2 * MM + ih) + (ih - im.height * s) / 2, width: im.width * s, height: im.height * s}); } catch (e) {} }
      else text(x, yy + 2 * MM, gw, ih, 'Foto não disponível neste aparelho', {a: 'c', col: G});
      const d = new Date(p.ts || Date.now()), it = p.item < 0 ? '' : FV ? (r.ent && r.ent[p.item] ? ' · Entrega ' + (p.item + 1) + (r.ent[p.item].nf ? ' – NF ' + r.ent[p.item].nf : '') : '') : (f.items[p.item] ? ' · Item ' + (p.item + 1) + ' – ' + f.items[p.item][0] : '');
      const lines = [...wrap('Foto ' + (k + j + 1) + it, FB, 8, gw - 4 * MM).slice(0, 2), ...(p.caption ? wrap(p.caption, FR, 8, gw - 4 * MM).slice(0, 2) : []),
        d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'})];
      let ty = yy + 2 * MM + ih + 1.5 * MM; lines.forEach((ln, q) => { page.drawText(san(ln), {x: M + x + 2 * MM, y: PH - ty - 8 * .86, size: 8, font: q === 0 ? FB : FR, color: K}); ty += 8 * 1.18; });
    }
  }
  pages.forEach((pg, i) => footer(pg, i + 1, pages.length));
  return doc.save();
}
