// Evolução mensal de cada barbeiro, em porcentagem (para premiar quem mais cresceu).
// Uso de rotina : node gerar-evolucao.js <pastaAtual> <arquivoSaida.json>
//     pastaAtual: onde o ArtifactData salvou cfg/main.json e dias/*.json do mês atual.
//     Guarda o retrato do mês em historico\AAAA-MM.json e refaz o arquivo da página.
// Importar meses antigos: node gerar-evolucao.js importar <linhas.txt> [<pastaAtual> <arquivoSaida.json>]
//     linhas.txt no mesmo formato do converter-appbarber.js (relatório analítico de comissões).
// O histórico local guarda valores em reais; o arquivo da página leva só percentuais, índices e contagens.
const fs = require('fs'), path = require('path');
const ler = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); } catch (e) { return null; } };
const p2 = n => String(n).padStart(2, '0');
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const nomeCurto = s => s.split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
const dirHist = path.join(__dirname, 'historico'); fs.mkdirSync(dirHist, { recursive: true });
// As mesmas regras da página da TV (gerar-tv.js)
const EXCLUIR = new Set();
// Quem saiu da barbearia não aparece na página (o histórico local continua guardado).
const OCULTAR = new Set();
const JUNTAR = {};
const NOMES = {};
const CORU = {};
const MIN_BASE = 20;      // atendimentos mínimos no período anterior para o percentual valer
const MIN_DIAS = 10;      // dias trabalhados mínimos no período anterior (quem entrou no fim do mês não tem base)
const COBERTURA = 0.8;   // a loja precisa ter dados em 80% dos dias úteis do período

let args = process.argv.slice(2);
// ---------- importar meses antigos a partir das linhas do AppBarber ----------
if (args[0] === 'importar') {
  const meses = {};   // mes -> { profs: {id: {nome, unidade, c: {dia: {comanda: [itens, valor]}}}}, cob: {unidade: Set} }
  const texto = fs.readFileSync(args[1], 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  // formato agregado (sem cliente):  "ANO 2026"  e depois  Unidade|Profissional|MMDD:atend:valor:combos MMDD:...
  const ano = (texto[0].match(/^ANO (\d{4})/) || [])[1];
  if (ano) for (const l of texto.slice(1)) {
    const [un, prof, dias] = l.split('|'); if (!dias) continue;
    const origem = 'ab-' + slug(un) + '-' + slug(prof); if (EXCLUIR.has(origem) || /recep/i.test(prof)) continue;
    const id = JUNTAR[origem] || origem;
    const unDest = JUNTAR[origem] ? (Object.keys(CORU).find(u => id.startsWith('ab-' + slug(u) + '-')) || un) : un;
    for (const t of dias.trim().split(/\s+/)) {
      const [md, n, v, cb] = t.split(':'), mes = ano + '-' + md.slice(0, 2), d = md.slice(2);
      const M = meses[mes] = meses[mes] || { profs: {}, cob: {} };
      (M.cob[un] = M.cob[un] || new Set()).add(d);
      const P = M.profs[id] = M.profs[id] || { nome: NOMES[id] || nomeCurto(prof), unidade: unDest, c: {} };
      // já vem somado por dia: guarda como "comandas" artificiais (combos primeiro, com 2 itens)
      const dia = P.c[d] = P.c[d] || {};
      for (let i = 0; i < +n; i++) dia[origem + i] = [i < +cb ? 2 : 1, i === 0 ? +v : 0];
    }
  }
  for (const l of ano ? [] : texto.filter(x => x.includes(' | '))) {
    const parts = l.split(' | ').map(s => s.trim()); if (parts.length < 8) continue;
    const [un, , comanda, prof, , data, valor] = parts;
    const nums = (data.match(/\d+/g) || []).map(Number); if (nums.length < 3) continue;
    const [d, m, a] = nums, mes = `${a}-${p2(m)}`, origem = 'ab-' + slug(un) + '-' + slug(prof);
    if (EXCLUIR.has(origem)) continue;
    const id = JUNTAR[origem] || origem;
    const M = meses[mes] = meses[mes] || { profs: {}, cob: {} };
    (M.cob[un] = M.cob[un] || new Set()).add(p2(d));
    const unDest = JUNTAR[origem] ? (Object.keys(CORU).find(u => id.startsWith('ab-' + slug(u) + '-')) || un) : un;
    const P = M.profs[id] = M.profs[id] || { nome: NOMES[id] || nomeCurto(prof), unidade: unDest, c: {} };
    const dia = P.c[p2(d)] = P.c[p2(d)] || {}, g = dia[origem + comanda] = dia[origem + comanda] || [0, 0];
    g[0]++; g[1] += parseFloat(valor.replace(/[^\d,]/g, '').replace(',', '.')) || 0;
  }
  const feitos = [];
  for (const [mes, M] of Object.entries(meses)) {
    const arq = path.join(dirHist, mes + '.json'), ant = ler(arq) || { mes, profs: {}, cob: {} };
    // substitui só as unidades que vieram neste arquivo (reimportar não duplica)
    const idsNovos = new Set(Object.keys(M.profs));
    for (const un of Object.keys(M.cob)) {
      for (const [id, p] of Object.entries(ant.profs)) if (p.unidade === un && !idsNovos.has(id)) delete ant.profs[id];
      ant.cob[un] = [...M.cob[un]].sort();
    }
    for (const [id, P] of Object.entries(M.profs)) {
      const d = {};
      for (const [dia, cs] of Object.entries(P.c)) { const l = Object.values(cs); d[dia] = [l.length, Math.round(l.reduce((s, g) => s + g[1], 0) * 100) / 100, l.filter(g => g[0] > 1).length]; }
      ant.profs[id] = { nome: P.nome, unidade: P.unidade, d };
    }
    ant.salvo = new Date().toISOString(); ant.origem = 'importado';
    fs.writeFileSync(arq, JSON.stringify(ant));
    feitos.push(mes + ' (' + Object.keys(M.cob).join(', ') + ')');
  }
  console.log(JSON.stringify({ importado: feitos }));
  args = args.slice(2);
  if (args.length < 2) process.exit(0);
}
const [curDir, outFile] = args;
const agora = new Date(), MES = `${agora.getFullYear()}-${p2(agora.getMonth() + 1)}`;
const cfg = ler(path.join(curDir, 'cfg', 'main.json')) || {};
const cad = Object.fromEntries((cfg.barbeiros || []).map(b => [b.id, b]));

// ---------- retrato do mês atual, a partir dos documentos do campeonato ----------
const dirDias = path.join(curDir, 'dias');
const docs = (fs.existsSync(dirDias) ? fs.readdirSync(dirDias) : []).filter(f => f.startsWith(MES) && f.endsWith('.json')).map(f => ler(path.join(dirDias, f))).filter(Boolean);
if (docs.length) {
  const snap = { mes: MES, salvo: agora.toISOString(), origem: 'campeonato', profs: {}, cob: {} };
  for (const d of docs) {
    if (EXCLUIR.has(d.barbeiro)) continue;
    const id = JUNTAR[d.barbeiro] || d.barbeiro, b = cad[id] || {}, orig = cad[d.barbeiro] || b, dia = d.dia.slice(8), ats = Object.values(d.a || {});
    if (!ats.length) continue;
    if (orig.unidade) { const c = snap.cob[orig.unidade] = snap.cob[orig.unidade] || []; if (!c.includes(dia)) c.push(dia); }
    const P = snap.profs[id] = snap.profs[id] || { nome: NOMES[id] || b.nome || id, unidade: b.unidade || '', d: {} };
    const x = P.d[dia] = P.d[dia] || [0, 0, 0];
    for (const a of ats) { x[0]++; x[1] = Math.round((x[1] + (+a.valor || 0)) * 100) / 100; if ((a.nivel || 0) > 0) x[2]++; }
  }
  for (const u of Object.keys(snap.cob)) snap.cob[u].sort();
  // loja por loja, fica a leitura mais completa (o campeonato pode ter menos dias do que o mês importado do sistema)
  const velho = ler(path.join(dirHist, MES + '.json')), tot = (s, un) => Object.values(s.profs).filter(p => p.unidade === un).reduce((n, p) => n + Object.values(p.d).reduce((m, x) => m + x[0], 0), 0);
  if (velho) for (const un of new Set(Object.values(velho.profs).map(p => p.unidade))) if (tot(velho, un) > tot(snap, un)) {
    for (const [id, p] of Object.entries(snap.profs)) if (p.unidade === un) delete snap.profs[id];
    for (const [id, p] of Object.entries(velho.profs)) if (p.unidade === un) snap.profs[id] = p;
    if (velho.cob[un]) snap.cob[un] = velho.cob[un];
  }
  fs.writeFileSync(path.join(dirHist, MES + '.json'), JSON.stringify(snap));
}

// ---------- comparação mês a mês ----------
const snaps = fs.readdirSync(dirHist).filter(f => /^\d{4}-\d\d\.json$/.test(f)).sort().map(f => ler(path.join(dirHist, f))).filter(Boolean);
const uteis = (mes, ate) => { const [a, m] = mes.split('-').map(Number), fim = Math.min(ate, new Date(a, m, 0).getDate()); let n = 0; for (let d = 1; d <= fim; d++) if (new Date(a, m - 1, d).getDay() !== 0) n++; return n; };
const ultimoDia = mes => { const [a, m] = mes.split('-').map(Number); return new Date(a, m, 0).getDate(); };
const mesAnt = mes => { const [a, m] = mes.split('-').map(Number), d = new Date(a, m - 2, 1); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`; };
const soma = (p, ate) => { const r = { n: 0, fat: 0, cb: 0, dias: 0 }; if (p) for (const [dia, x] of Object.entries(p.d)) if (+dia <= ate) { r.n += x[0]; r.fat += x[1]; r.cb += x[2]; r.dias++; } return r; };
const cobre = (s, un, ate) => { const dias = ((s && s.cob[un]) || []).filter(d => +d <= ate).length, u = uteis(s.mes, ate); return u > 0 && dias >= COBERTURA * u; };
const pc = (a, b) => b > 0 ? Math.round((a - b) / b * 100) : null;
const porMes = Object.fromEntries(snaps.map(s => [s.mes, s]));
const meses = snaps.map(s => s.mes).slice(-12);
const unidades = [...new Set(snaps.flatMap(s => Object.values(s.profs).map(p => p.unidade)).filter(Boolean))];
// janela de cada mês por loja: mês fechado = mês inteiro; mês em andamento = do dia 1 até o último dia com dados
const comp = {};
for (const mes of meses) {
  const s = porMes[mes], ant = porMes[mesAnt(mes)]; comp[mes] = {};
  for (const un of unidades) {
    // o dia de hoje ainda está em andamento: a janela do mês atual vai só até o último dia já fechado
    const cheio = mes !== MES, ult = Math.max(0, ...((s.cob[un] || []).map(Number).filter(d => cheio || d < agora.getDate())));
    const ate = cheio ? 31 : ult;
    comp[mes][un] = { ate: cheio ? ultimoDia(mes) : ult, cheio, ok: ate > 0 && cobre(s, un, ate), okAnt: !!ant && ate > 0 && cobre(ant, un, ate) };
  }
}
const ids = [...new Set(snaps.flatMap(s => Object.keys(s.profs)))];
const profs = ids.map(id => {
  const ult = snaps.slice().reverse().find(s => s.profs[id]).profs[id], b = cad[id] || {};
  const unidade = b.unidade || ult.unidade, m = {};
  let baseFat = null, baseTk = null;
  for (const mes of meses) {
    const s = porMes[mes], ant = porMes[mesAnt(mes)], c = comp[mes][unidade] || { ate: 31 };
    const cheio = soma(s.profs[id], 31), a = soma(s.profs[id], c.cheio ? 31 : c.ate), b0 = ant ? soma(ant.profs[id], c.cheio ? 31 : c.ate) : null;
    const tk = cheio.n ? cheio.fat / cheio.n : 0;
    if (baseFat === null && cheio.fat > 0) { baseFat = cheio.fat; baseTk = tk; }
    const r = { atend: cheio.n, dias: cheio.dias, combo: cheio.n ? Math.round(cheio.cb / cheio.n * 100) : null,
      iFat: baseFat ? Math.round(cheio.fat / baseFat * 100) : null, iTicket: baseTk ? Math.round(tk / baseTk * 100) : null, v: null, motivo: null };
    // no começo do mês a janela é curta: os mínimos encolhem junto
    const ut = uteis(mes, c.cheio ? 31 : c.ate), minDias = Math.min(MIN_DIAS, Math.ceil(0.4 * ut));
    if (b0) r.dp = [a.dias, b0.dias];
    if (!ant) r.motivo = 'primeiro';
    else if (!c.ok || !c.okAnt) r.motivo = 'incompleto';
    else if (!a.n) r.motivo = 'semdados';
    else if (b0.n < Math.min(MIN_BASE, 2 * ut) || b0.dias < minDias) r.motivo = 'base';
    else if (a.dias < minDias) r.motivo = 'poucos';
    else r.v = { fat: pc(a.fat, b0.fat), atend: pc(a.n, b0.n), ticket: pc(a.fat / a.n, b0.fat / b0.n), combo: Math.round(a.cb / a.n * 100) - Math.round(b0.cb / b0.n * 100) };
    m[mes] = r;
  }
  return { id, nome: NOMES[id] || b.nome || ult.nome, unidade, cor: b.cor || CORU[unidade] || '#e9c46a', m };
}).filter(p => !OCULTAR.has(p.id) && meses.slice(-2).some(mes => p.m[mes].atend > 0));   // quem não atende há dois meses sai da lista

const antigo = ler(outFile);
const manter = process.argv.includes('manter');
const out = { gerado: manter && antigo && antigo.gerado ? antigo.gerado : agora.toISOString(), atual: MES, meses, minBase: MIN_BASE, minDias: MIN_DIAS,
  unidades: unidades.map(u => ({ nome: u, cor: CORU[u] || '#e9c46a' })), comp, profs };
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(out));
console.log(JSON.stringify({ ok: true, meses, profissionais: profs.length, arquivo: outFile }));
