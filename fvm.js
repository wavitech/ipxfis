/* IPX FIS – Fichas de inspeção de material (FIM / FVM), no formato IPX-SGQ-FORM.03.3 (procedimento IPX-SGQ-PO.03).
   Cada ficha é de um material; cada coluna (entrega) é um recebimento: data, NF, fornecedor, lote, quantidade, certificado
   e as verificações abaixo. [verificação, método, critério]. by WGNR */
const FVMS = [
  {code: 'FVM.01', title: 'AÇO PARA CONCRETO (CA-50 / CA-60)', esp: 'Bitola / categoria (ex.: Ø10,0 CA-50)', un: 'kg', items: [
    ['Quantidade e bitolas conforme NF / romaneio', 'Conferência e pesagem / contagem', 'Conforme NF e pedido'],
    ['Identificação dos feixes (etiqueta da usina, corrida / lote)', 'Visual', 'Etiqueta legível em todos os feixes'],
    ['Aspecto: sem corrosão profunda, amassados, dobras ou deformações', 'Visual', 'Oxidação superficial leve aceitável (NBR 7480)'],
    ['Certificado de qualidade da usina (NBR 7480) compatível com a corrida', 'Documental', 'Certificado com a corrida / lote da NF'],
    ['Armazenamento sobre base ~30 cm do solo, separado por bitola e identificado', 'Visual', 'IPX-SGQ-PO.03 / TAM']]},
  {code: 'FVM.02', title: 'CIMENTO PORTLAND', esp: 'Tipo (ex.: CP II-Z-40)', un: 'sacos', items: [
    ['Tipo e classe do cimento conforme carta traço', 'Documental / embalagem', 'Igual à carta traço aprovada'],
    ['Quantidade conforme NF', 'Contagem', 'Conforme NF'],
    ['Sacos íntegros, secos, sem empedramento', 'Visual / tato', 'Sem sacos rasgados ou endurecidos'],
    ['Data de fabricação / validade', 'Embalagem', 'Dentro da validade do fabricante'],
    ['Certificado de qualidade do fabricante (NBR 16697)', 'Documental', 'Certificado do lote'],
    ['Armazenamento coberto, sobre estrado, pilhas de até 10 sacos', 'Visual', 'IPX-SGQ-PO.03 / TAM']]},
  {code: 'FVM.03', title: 'AGREGADOS (AREIA, BRITA, SEIXO, RACHÃO, BICA)', esp: 'Tipo (ex.: brita nº 1, areia média)', un: 'm³', items: [
    ['Tipo / graduação conforme especificado (carta traço ou projeto)', 'Visual', 'Conforme pedido / carta traço'],
    ['Volume conforme NF (cubagem da caçamba)', 'Medição da caçamba', 'Conforme NF'],
    ['Isento de torrões de argila, matéria orgânica e contaminação', 'Visual', 'Sem contaminação visível'],
    ['Procedência de jazida / pedreira licenciada', 'Documental', 'Licença ambiental válida do fornecedor'],
    ['Laudos de caracterização exigidos pelo PIT (granulometria, pulverulento, RAA…)', 'Documental', 'Laudos válidos e conformes'],
    ['Estocagem em baia separada por tipo, sem contato com o solo', 'Visual', 'IPX-SGQ-PO.03 / TAM']]},
  {code: 'FVM.04', title: 'ADITIVOS PARA CONCRETO', esp: 'Produto / fabricante', un: 'L', items: [
    ['Produto e fabricante conforme carta traço', 'Documental / rótulo', 'Igual à carta traço aprovada'],
    ['Embalagem lacrada, identificada, sem vazamentos', 'Visual', 'Sem avarias'],
    ['Lote e validade', 'Rótulo', 'Dentro da validade'],
    ['Certificado / boletim técnico (NBR 11768) e FISPQ', 'Documental', 'Documentos do lote recebidos'],
    ['Armazenamento coberto em área de produtos químicos', 'Visual', 'IPX-SGQ-PO.03 (gaiola de químicos)']]},
  {code: 'FVM.05', title: 'TUBOS DE CONCRETO PARA BUEIROS', esp: 'Diâmetro e classe (ex.: Ø1,00 CA-2)', un: 'pç', items: [
    ['Diâmetro, classe e tipo (simples / armado) conforme projeto', 'Marcação / medição', 'Conforme projeto de drenagem'],
    ['Marcação do fabricante (classe, data de fabricação, lote)', 'Visual', 'Marcação legível (NBR 8890)'],
    ['Sem trincas, fissuras, quebras de ponta ou bolsa', 'Visual', 'NBR 8890 – itens 5.2.1.1 a 5.2.1.3'],
    ['Sem armadura exposta, falhas de concretagem ou ninhos', 'Visual', 'NBR 8890'],
    ['Certificado / laudo do lote (compressão diametral, absorção)', 'Documental', 'Laudo do lote recebido'],
    ['Descarga e estocagem sem impacto, tubos calçados', 'Visual', 'IPX-SGQ-PO.03 / TAM']]},
  {code: 'FVM.06', title: 'ESTRUTURA METÁLICA – CHAPAS E PERFIS', esp: 'Aço / perfil (ex.: ASTM A588 W310x38,7)', un: 'kg', items: [
    ['Especificação do aço conforme projeto (norma e grau)', 'Documental / marcação', 'Conforme lista de materiais do projeto'],
    ['Certificado de usina rastreável (corrida) para cada lote', 'Documental', 'Corrida do certificado = marcação da peça'],
    ['Dimensões e espessuras conforme romaneio', 'Trena / paquímetro', 'Tolerâncias da norma do produto'],
    ['Sem corrosão acentuada, dupla laminação, empenamento ou amassados', 'Visual', 'Sem defeitos prejudiciais'],
    ['Identificação / marca de montagem das peças', 'Visual', 'Marcação legível conforme romaneio'],
    ['Armazenamento sobre calços, longe do solo e com drenagem', 'Visual', 'IPX-SGQ-PO.03 / TAM']]},
  {code: 'FVM.07', title: 'PARAFUSOS, PORCAS E ARRUELAS ESTRUTURAIS', esp: 'Especificação (ex.: ASTM A325 M20x70)', un: 'conj.', items: [
    ['Especificação, diâmetro e comprimento conforme projeto', 'Marcação / medição', 'Conforme lista de parafusos'],
    ['Marcação de cabeça (grau / fabricante)', 'Visual', 'Marcação legível'],
    ['Certificado do lote (parafuso, porca e arruela)', 'Documental', 'Certificado com o nº do lote'],
    ['Roscas e galvanização sem danos ou corrosão', 'Visual', 'Sem avarias'],
    ['Embalagem fechada, identificada por lote, em local seco', 'Visual', 'IPX-SGQ-PO.03 / TAM']]},
  {code: 'FVM.08', title: 'CONSUMÍVEIS DE SOLDAGEM', esp: 'Classificação AWS (ex.: E7018 Ø3,25)', un: 'kg', items: [
    ['Classificação AWS conforme EPS qualificada', 'Documental / embalagem', 'Igual à EPS'],
    ['Certificado do fabricante do lote', 'Documental', 'Certificado com o nº do lote'],
    ['Embalagem íntegra e lacrada (eletrodos básicos)', 'Visual', 'Sem umidade ou avarias'],
    ['Lote e validade identificados', 'Embalagem', 'Dentro da validade'],
    ['Armazenamento em estufa / local seco conforme fabricante', 'Visual / termômetro', 'Temperatura de estufa do fabricante']]},
  {code: 'FVM.09', title: 'TINTAS E SOLVENTES', esp: 'Produto / cor (ex.: epóxi N6,5)', un: 'L', items: [
    ['Produto conforme esquema de pintura do projeto', 'Documental / rótulo', 'Igual ao esquema aprovado'],
    ['Lote e validade (componentes A e B)', 'Rótulo', 'Dentro da validade'],
    ['Boletim técnico, certificado do lote e FISPQ', 'Documental', 'Documentos recebidos'],
    ['Embalagens lacradas, sem vazamentos ou amassados', 'Visual', 'Sem avarias'],
    ['Armazenamento ventilado em área de produtos químicos', 'Visual', 'IPX-SGQ-PO.03 (gaiola de químicos)']]},
  {code: 'FVM.10', title: 'PLACAS DE SINALIZAÇÃO E DEFENSAS METÁLICAS', esp: 'Tipo / dimensão (ex.: placa R-1 0,80 m)', un: 'pç', items: [
    ['Tipo, dimensões e espessura conforme projeto de sinalização', 'Trena / paquímetro', 'Conforme projeto'],
    ['Película retrorrefletiva do tipo especificado (NBR 14644)', 'Visual / documental', 'Tipo de película do projeto'],
    ['Galvanização de defensas e suportes sem falhas (NBR 6970)', 'Visual', 'Sem falhas de zinco ou corrosão'],
    ['Sem amassados, riscos ou deformações', 'Visual', 'Sem avarias'],
    ['Certificado / laudo do fabricante', 'Documental', 'Certificado do lote']]},
  {code: 'FVM.11', title: 'MATERIAIS EM GERAL (RECEBIMENTO)', esp: 'Descrição do material', un: 'und', items: [
    ['Material conforme pedido de compra e NF (especificação, marca, modelo)', 'Documental / visual', 'Conforme pedido'],
    ['Quantidade conforme NF', 'Contagem / medição', 'Conforme NF'],
    ['Integridade: sem avarias, umidade ou contaminação', 'Visual', 'Sem avarias'],
    ['Identificação / rastreabilidade (lote, validade)', 'Visual', 'Identificado'],
    ['Certificado de qualidade quando exigido pelo PIT', 'Documental', 'Recebido e conforme'],
    ['Armazenamento conforme TAM / fabricante', 'Visual', 'IPX-SGQ-PO.03 / TAM']]},
];
FVMS.forEach(f => FORMS.push(Object.assign({rev: '03', data: 'IPX-SGQ-FORM.03.3', grupo: 'Recebimento de materiais (FVM)', pit: '', kind: 'fvm'}, f)));

/* itens dos PITs que pedem inspeção de recebimento de material ("FVM do aço", "Ficha de Inspeção de Material", certificados) */
(function () {
  const civ = {'6.1': ['FVM.11'], '7.5': ['FVM.01'], '10.1': ['FVM.01'], '8.1': ['FVM.02'], '9.2': ['FVM.02'], '8.2': ['FVM.03'], '8.3': ['FVM.03'],
    '9.3': ['FVM.03'], '9.4': ['FVM.03'], '8.5': ['FVM.04'], '9.6': ['FVM.04'], '12.1': ['FVM.09']};
  const MAP = {
    acesso: {'': {'6.1': ['FVM.11'], '8.1': ['FVM.02'], '9.2': ['FVM.02'], '8.2': ['FVM.03'], '8.3': ['FVM.03'], '9.3': ['FVM.03'], '9.4': ['FVM.03'],
      '14.1': ['FVM.03'], '15.1': ['FVM.03'], '8.5': ['FVM.04'], '9.6': ['FVM.04'], '10.1': ['FVM.01'], '12.1': ['FVM.05'], '16.1': ['FVM.10'], '17.1': ['FVM.11']}},
    viaduto: {'': civ, 'EM ': {'2.1': ['FVM.06'], '5.1': ['FVM.06'], '3.3': ['FVM.07'], '4.9': ['FVM.08']}},
    passarela: {'': civ, 'EM ': {'2.1': ['FVM.06'], '5.1': ['FVM.06'], '3.3': ['FVM.07'], '4.9': ['FVM.08']}},
  };
  for (const o of OBRAS) for (const p of o.pits) {
    const m = (MAP[o.id] || {})[/metálica/i.test(p.nome) ? 'EM ' : ''] || {};
    for (const it of p.items) for (const c of (m[it[0]] || [])) if (!it[4].includes(c)) it[4].push(c);
  }
})();
