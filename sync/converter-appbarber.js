// Converte linhas do relatório de Comissões (analítico) do AppBarber em documentos do campeonato,
// juntando com o que já está gravado, e diz quais documentos mudaram.
// Uso: node converter-appbarber.js <linhas.txt> <pastaAtual> <pastaSaida>
//   linhas.txt : uma linha por item:  Unidade | CodigoItem | Comanda | Profissional | Item | dd/mm/aaaa hh:mm | R$ valor | Pagamento | Cliente
//   pastaAtual : onde o ArtifactData salvou os documentos atuais (pastaAtual/dias/*.json e pastaAtual/cfg/main.json)
//   pastaSaida : onde este script grava os documentos a enviar
// Regras: 1 atendimento = 1 comanda de 1 profissional. Mais de um item = combo simples (+1);
// serviço extra + produto = combo completo (+2). Serviço de alto valor (química) vale 3 pontos base.
const fs = require('fs'), path = require('path');
const [, , inFile, curDir, outDir] = process.argv;
const PRODUTO = /pomada|shampoo|xampu|[oó]leo|cera|gel\b|minoxidil|balm|condicionador|t[oô]nico|spray|p[oó] |perfume|lo[cç][aã]o|creme|kit/i;
const ALTO = /luzes|selagem|pigmenta|progressiva|qu[ií]mica|platinad|alisamento|colora|relaxamento|botox/i;
const CORES = ['#e2ad45', '#6cb4ee', '#f08a5d', '#9ad66b', '#c79bf2', '#f2a0c0', '#5fd4c4', '#f3d36b', '#ff9d6e', '#8fb8ff', '#b7e07a', '#e6a3ff'];
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const nomeCurto = s => s.split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
const ler = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const p2 = n => String(n).padStart(2, '0');

const novos = {}, barbeiros = {};
for (const l of fs.readFileSync(inFile, 'utf8').split(/\r?\n/).filter(x => x.includes(' | '))) {
  const parts = l.split(' | ').map(s => s.trim());
  if (parts.length < 9) continue;
  const [un, cod, comanda, prof, item, data, valor, pag] = parts, cliente = parts.slice(8).join(' | ');
  const nums = (data.match(/\d+/g) || []).map(Number); if (nums.length < 5) continue;
  const [d, m, a, hh, mm] = nums;
  const bid = 'ab-' + slug(un) + '-' + slug(prof);
  barbeiros[bid] = { id: bid, nome: nomeCurto(prof), unidade: un };
  const docId = `${a}-${p2(m)}-${p2(d)}_${bid}`;
  const doc = novos[docId] = novos[docId] || { mes: `${a}-${p2(m)}`, dia: `${a}-${p2(m)}-${p2(d)}`, barbeiro: bid, grupos: {} };
  const g = doc.grupos['c' + comanda] = doc.grupos['c' + comanda] || { det: [], pag, cliente, ts: Infinity };
  g.det.push({ c: cod, n: item, v: parseFloat(valor.replace(/[^\d,]/g, '').replace(',', '.')) || 0 });
  g.ts = Math.min(g.ts, new Date(a, m - 1, d, hh, mm).getTime());
}
function montar(det, base) {
  const prods = det.filter(i => PRODUTO.test(i.n)), servs = det.filter(i => !PRODUTO.test(i.n));
  const nivel = prods.length && servs.length > 1 ? 2 : det.length > 1 ? 1 : 0;
  return { sv: 'appbarber', desc: det.map(i => i.n).join(' + '), cliente: base.cliente, valor: Math.round(det.reduce((s, i) => s + i.v, 0) * 100) / 100, custo: 0,
    pts: (servs.some(i => ALTO.test(i.n)) ? 3 : 1) + nivel, nivel, pag: base.pag, pixOk: true, ts: base.ts, det, prods: prods.map(i => ({ n: i.n, q: 1, v: i.v })) };
}
fs.mkdirSync(path.join(outDir, 'dias'), { recursive: true });
const gravar = []; let novosAt = 0, novosItens = 0;
for (const [docId, nv] of Object.entries(novos)) {
  const atual = ler(path.join(curDir, 'dias', docId + '.json'));
  const doc = atual ? JSON.parse(JSON.stringify(atual)) : { mes: nv.mes, dia: nv.dia, barbeiro: nv.barbeiro, origem: 'appbarber', a: {} };
  doc.a = doc.a || {};
  for (const [k, g] of Object.entries(nv.grupos)) {
    const ex = doc.a[k], det = ex && ex.det ? ex.det.slice() : [];
    if (!ex) novosAt++;
    for (const i of g.det) if (!det.some(x => x.c === i.c)) { det.push(i); novosItens++; }
    doc.a[k] = montar(det, { cliente: ex ? ex.cliente : g.cliente, pag: ex ? ex.pag : g.pag, ts: ex ? Math.min(ex.ts, g.ts) : g.ts });
  }
  if (atual && JSON.stringify(atual) === JSON.stringify(doc)) continue;
  const fp = path.join(outDir, 'dias', docId + '.json');
  fs.writeFileSync(fp, JSON.stringify(doc));
  gravar.push({ op: 'set', collection: 'dias', doc_id: docId, file_path: fp, jaExiste: !!atual });
}
let cfg = null;
const cfgAtual = ler(path.join(curDir, 'cfg', 'main.json'));
if (cfgAtual) {
  const lista = (cfgAtual.barbeiros || []).slice(), faltam = Object.values(barbeiros).filter(b => !lista.some(x => x.id === b.id));
  if (faltam.length) {
    faltam.forEach(b => lista.push({ ...b, cor: CORES[lista.length % CORES.length], metaSemana: 0, metaMes: 0, capDia: 0 }));
    const fp = path.join(outDir, 'cfg-update.json');
    fs.writeFileSync(fp, JSON.stringify({ barbeiros: lista }));
    cfg = { op: 'update', collection: 'cfg', doc_id: 'main', file_path: fp, barbeirosNovos: faltam.map(b => b.nome + ' (' + b.unidade + ')') };
  }
}
console.log(JSON.stringify({ novosAtendimentos: novosAt, novosItens, gravar, cfg }, null, 1));
