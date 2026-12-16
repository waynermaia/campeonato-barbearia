// Gera o arquivo de dados da página da TV (sem nenhum valor em reais e sem nome de cliente).
// Uso: node gerar-tv.js <pastaAtual> <arquivoSaida.json>
//   pastaAtual : onde o ArtifactData salvou cfg/main.json e dias/*.json do mês
const fs = require('fs'), path = require('path');
const [, , curDir, outFile] = process.argv;
const ler = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); } catch (e) { return null; } };
const p2 = n => String(n).padStart(2, '0');
const agora = new Date();
const MES = `${agora.getFullYear()}-${p2(agora.getMonth() + 1)}`, HOJE = `${MES}-${p2(agora.getDate())}`;
const cfg = ler(path.join(curDir, 'cfg', 'main.json')) || {};
const dirDias = path.join(curDir, 'dias');
const docs = (fs.existsSync(dirDias) ? fs.readdirSync(dirDias) : []).filter(f => f.startsWith(MES) && f.endsWith('.json')).map(f => ler(path.join(dirDias, f))).filter(Boolean);
const foco = (cfg.produtoFoco || '').trim().toLowerCase(), metaFoco = +cfg.metaProdutoFoco || 0;
const pct = (v, m) => m > 0 ? Math.min(999, Math.round(v / m * 100)) : null;
// Fidelização: contagens lidas do AppBarber (gravar-fid.js). Só vale a leitura do mês atual.
const fidArq = ler(path.join(__dirname, 'fidelizacao.json')) || {}, fidDe = {};
for (const u of Object.values(fidArq.unidades || {})) if (u.mes === MES) Object.assign(fidDe, u.profs || {});
// Taxa de um grupo só aparece com 30 clientes ou mais (com poucos clientes o percentual engana).
const taxa = l => { const c = l.reduce((s, p) => s + (p.fidCli || 0), 0), r = l.reduce((s, p) => s + (p.fidRet || 0), 0); return c >= 30 ? Math.round(r / c * 100) : null; };
// Nome exibido na TV quando o cadastro do sistema veio com erro de digitação.
const NOMES = {};
const HOJEN = agora.getDate();
// Metas de serviços: mesma lista e mesma regra do painel (palavras no nome do item, sem acento).
const SERV_PAD = [['sobrancelha', 'Sobrancelha', 'sobrancel'], ['limpeza-pele', 'Limpeza de pele', 'limpeza de pele, limpeza americana'], ['hig-completa', 'Higienização completa', 'higienizacao completa'], ['hig-simples', 'Higienização simples', 'higienizacao simples'], ['hig-nariz', 'Higienização nariz/orelha', 'nariz, orelha'], ['selagem', 'Selagem', 'selagem'], ['hidratacao', 'Hidratação', 'hidratacao'], ['pigmentacao', 'Pigmentação', 'pigmentacao, camuflagem'], ['acabamento', 'Acabamento', 'acabamento'], ['quimica', 'Química (alinhamento, botox, luzes)', 'alinhamento, botox, desondulacao, luzes, platinado, pintura'], ['manicure', 'Manicure e pedicure', 'manicure, pedicure'], ['penteado', 'Penteado', 'penteado']].map(([id, nome, chaves]) => ({ id, nome, chaves }));
const SERV = Array.isArray(cfg.servMeta) && cfg.servMeta.length ? cfg.servMeta : SERV_PAD;
const semAc = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const catServ = n => { const t = semAc(n); return SERV.find(s => String(s.chaves || '').split(',').map(k => semAc(k).trim()).filter(Boolean).some(k => t.includes(k))); };
const metaServ = (id, u) => { const m = ((cfg.metasServ || {})[MES] || {})[id]; if (m && typeof m === 'object') return +m[u] || 0;
  if (id === 'sobrancelha') { const v = (cfg.metasSobrancelha || {})[MES]; return v && typeof v === 'object' ? +v[u] || 0 : +v || 0; } return 0; };
const prodGeral = {};
let ultimo = 0;
// Quem não é barbeiro (dono, conta da loja) não entra no campeonato.
const EXCLUIR = new Set();
// Juntar um profissional que aparece em mais de uma unidade: id de origem -> id de destino.
const JUNTAR = {};
const alvo = id => JUNTAR[id] || id;
// Quem saiu da barbearia: o nome some da TV, mas o que ele atendeu continua contando no total e na meta da loja.
const OCULTAR = new Set();
let profs = (cfg.barbeiros || []).filter(b => !EXCLUIR.has(b.id) && !JUNTAR[b.id]).map(b => {
  const ids = new Set([b.id, ...Object.keys(JUNTAR).filter(k => JUNTAR[k] === b.id)]);
  let fat = 0, fatHoje = 0, n = 0, nHoje = 0, combos = 0, focoQtd = 0; const prods = {}, porDia = {}, servQ = {};
  for (const d of docs.filter(x => ids.has(x.barbeiro))) for (const a of Object.values(d.a || {})) {
    fat += +a.valor || 0; n++; if ((a.nivel || 0) > 0) combos++;
    for (const nItem of (a.det && a.det.length ? a.det.map(x => x.n) : String(a.desc || '').split(' + '))) { const c = catServ(nItem); if (c) servQ[c.id] = (servQ[c.id] || 0) + 1; }
    porDia[d.dia] = (porDia[d.dia] || 0) + 1;
    if (d.dia === HOJE) { fatHoje += +a.valor || 0; nHoje++; }
    if (a.ts > ultimo) ultimo = a.ts;
    for (const p of a.prods || []) {
      const q = +p.q || 1; prods[p.n] = (prods[p.n] || 0) + q; prodGeral[p.n] = (prodGeral[p.n] || 0) + q;
      if (foco && p.n.toLowerCase().includes(foco)) focoQtd += q;
    }
  }
  const metaDia = +b.metaDia || +cfg.metaDia || 0, metaMes = +b.metaMes || 0, ticket = n ? fat / n : 0;
  const top = Object.entries(prods).sort((x, y) => y[1] - x[1])[0];
  const f = [...ids].reduce((a, id) => { const x = fidDe[id]; if (x) { a[0] += x[0]; a[1] += x[1]; } return a; }, [0, 0]);
  // recorde: melhor dia do mês; "recHoje" quando hoje já passou todos os outros dias
  const outros = Object.entries(porDia).filter(([d]) => d !== HOJE).map(([, q]) => q), maxOutros = outros.length ? Math.max(...outros) : 0;
  // semana: últimos 7 dias (com hoje) e os 7 anteriores
  const janela = (de, ate) => Object.entries(porDia).reduce((s, [d, q]) => { const k = +d.slice(8); return k >= de && k <= ate ? s + q : s; }, 0);
  return {
    rec: Math.max(maxOutros, nHoje), recHoje: outros.length >= 5 && nHoje > maxOutros,
    _dias: porDia, _nAntes: n - nHoje, _fat: fat, _fatAntes: fat - fatHoje, _metaMes: metaMes, _pMesAntes: pct(fat - fatHoje, metaMes),
    _sem: janela(HOJEN - 6, HOJEN), _semAnt: HOJEN >= 14 ? janela(HOJEN - 13, HOJEN - 7) : null,
    fid: f[0] >= 10 ? Math.round(f[1] / f[0] * 100) : null, fidCli: f[0], fidRet: f[1],
    id: b.id, nome: NOMES[b.id] || b.nome, unidade: b.unidade, cor: b.cor, atend: n, atendHoje: nHoje,
    combo: n ? Math.round(combos / n * 100) : 0,
    pDia: pct(fatHoje, metaDia), pMes: pct(fat, metaMes),
    prodFaltam: foco && metaFoco ? Math.max(0, metaFoco - focoQtd) : null, prodQtd: focoQtd,
    servFaltam: metaMes > 0 && ticket > 0 ? Math.max(0, Math.ceil((metaMes - fat) / ticket)) : null,
    topProd: top ? top[0] : '',
    // metas de serviços (sem ser corte e barba): só os que têm meta na unidade, como [feitos, meta]
    serv: Object.fromEntries(SERV.filter(s => metaServ(s.id, b.unidade) > 0).map(s => [s.id, [servQ[s.id] || 0, metaServ(s.id, b.unidade)]]))
  };
});
const CORU = {};
const unidades = [...new Set(profs.map(p => p.unidade))].map(u => ({ nome: u, cor: CORU[u] || '#e9c46a', fid: taxa(profs.filter(p => p.unidade === u)), profs: profs.filter(p => p.unidade === u) }));
// ---- ritmo: o que já fez + média dos dias completos × dias úteis (seg a sáb) que ainda faltam ----
const ultimoDia = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate();
let restam = 0; for (let d = agora.getDate() + 1; d <= ultimoDia; d++) if (new Date(agora.getFullYear(), agora.getMonth(), d).getDay() !== 0) restam++;
for (const u of unidades) {
  const dias = {}; for (const p of u.profs) for (const [d, q] of Object.entries(p._dias)) dias[d] = (dias[d] || 0) + q;
  const completos = Object.keys(dias).filter(d => d !== HOJE).length;
  u.rec = Object.values(dias).length ? Math.max(...Object.values(dias)) : 0;
  for (const p of u.profs) p.proj = completos > 0 ? Math.round(p.atend + p._nAntes / completos * restam) : null;
  u.proj = completos > 0 ? u.profs.reduce((s, p) => s + p.proj, 0) : null;
  // meta geral da loja: a que o dono cadastrou; sem ela, a soma das metas individuais quando todos têm meta.
  // Para a TV vão só percentuais e contagem de atendimentos, nunca valores em reais.
  const somaInd = u.profs.every(p => p._metaMes > 0) ? u.profs.reduce((s, p) => s + p._metaMes, 0) : 0;
  const metaU = +(cfg.metasUnidade || {})[u.nome] || somaInd, fatU = u.profs.reduce((s, p) => s + p._fat, 0), nU = u.profs.reduce((s, p) => s + p.atend, 0);
  const fatAntes = u.profs.reduce((s, p) => s + p._fatAntes, 0);
  // média por dia com dados: é o que compara de forma justa quando uma loja tem menos dias carregados
  u.dias = Object.keys(dias).length;
  u._diasSem = Object.keys(dias).filter(d => { const k = +d.slice(8); return k >= HOJEN - 6 && k <= HOJEN; }).length;
  for (const p of u.profs) p.media = u.dias ? Math.round(p.atend / u.dias * 10) / 10 : null;
  // meta do dia da loja: a meta do mês dividida pelos dias úteis do mês (só percentual vai para a TV)
  let uteisMes = 0; for (let d = 1; d <= ultimoDia; d++) if (new Date(agora.getFullYear(), agora.getMonth(), d).getDay() !== 0) uteisMes++;
  u.pDiaLoja = metaU > 0 && uteisMes > 0 && agora.getDay() !== 0 ? pct(fatU - fatAntes, metaU / uteisMes) : null;
  // mês incompleto no banco (faltam dias carregados): não mostra a meta da loja, para não exibir um percentual falso
  let uteisPassados = 0; for (let d = 1; d <= agora.getDate(); d++) if (new Date(agora.getFullYear(), agora.getMonth(), d).getDay() !== 0) uteisPassados++;
  u.mesCompleto = Object.keys(dias).length >= 0.8 * uteisPassados;
  if (!u.mesCompleto) { u.pMeta = null; u.faltaAtend = null; u.projMeta = null; continue; }
  u.pMeta = pct(fatU, metaU);
  u.faltaAtend = metaU > 0 && nU > 0 ? Math.max(0, Math.ceil((metaU - fatU) / (fatU / nU))) : null;
  u.projMeta = metaU > 0 && completos > 0 ? pct(fatU + fatAntes / completos * restam, metaU) : null;
}
// ---- quem saiu: sai das listas e dos rankings; a loja guarda só a soma do que eles fizeram ----
const todos = profs;
for (const u of unidades) {
  const oc = u.profs.filter(p => OCULTAR.has(p.id));
  if (oc.length) u.oc = { atend: oc.reduce((s, p) => s + p.atend, 0), hoje: oc.reduce((s, p) => s + p.atendHoje, 0), combos: Math.round(oc.reduce((s, p) => s + p.combo * p.atend / 100, 0)) };
  u.profs = u.profs.filter(p => !OCULTAR.has(p.id));
}
profs = profs.filter(p => !OCULTAR.has(p.id));
// ---- sobe e desce: posição de agora contra a posição no fim do dia anterior ----
const ord = (l, pm, at) => l.slice().sort((a, b) => (pm(b) ?? -1) - (pm(a) ?? -1) || at(b) - at(a)).map(p => p.id);
const meta3 = profs.filter(p => p.pMes !== null).length >= 3;   // meta só ordena com 3 ou mais metas (igual à página)
const posAgora = ord(profs, p => meta3 ? p.pMes : 0, p => p.atend), posAntes = ord(profs, p => meta3 ? p._pMesAntes : 0, p => p._nAntes);
const temOntem = profs.some(p => p._nAntes > 0);
// mês incompleto em alguma loja: o ranking geral passa a valer pela média por dia (e as setas somem)
const parcial = unidades.some(u => !u.mesCompleto);
for (const p of profs) p.delta = temOntem && !parcial ? posAntes.indexOf(p.id) - posAgora.indexOf(p.id) : null;
// ---- destaques da semana: dão vez a quem não lidera em volume ----
const destaques = [], virg = v => String(v).replace('.', ',');
const cartao = (rotulo, icone, p, valor) => { if (p) destaques.push({ rotulo, icone, id: p.id, nome: p.nome, unidade: p.unidade, cor: p.cor, valor }); };
const uDe = Object.fromEntries(unidades.map(u => [u.nome, u]));
const semDia = p => uDe[p.unidade]._diasSem ? p._sem / uDe[p.unidade]._diasSem : 0;
const maior = (l, f) => l.slice().sort((a, b) => f(b) - f(a))[0];
const sem1 = maior(profs.filter(p => p._sem > 0), p => parcial ? semDia(p) : p._sem);
cartao('Semana mais forte', 'fogo', sem1, sem1 && (parcial ? virg(Math.round(semDia(sem1) * 10) / 10) + ' atendimentos por dia' : sem1._sem + ' atendimentos em 7 dias'));
const cres = maior(profs.filter(p => uDe[p.unidade].mesCompleto && p._semAnt !== null && p._sem - p._semAnt > 0), p => p._sem - p._semAnt);
cartao('Quem mais cresceu', 'sobe', cres, cres && '+' + (cres._sem - cres._semAnt) + ' sobre a semana anterior');
const minAt = parcial ? 5 : 20;
const cmb = maior(profs.filter(p => p.atend >= minAt && p.combo > 0), p => p.combo);
cartao('Melhor taxa de combo', 'caixa', cmb, cmb && cmb.combo + '% dos atendimentos');
const mfid = maior(profs.filter(p => p.fid !== null && p.fidCli >= 20), p => p.fid);
cartao('Melhor fidelização', 'coracao', mfid, mfid && mfid.fid + '% dos clientes voltaram');
const mrec = maior(profs.filter(p => p.rec > 0), p => p.rec);
cartao('Recorde num dia', 'trofeu', mrec, mrec && mrec.rec + ' atendimentos num só dia');
// ---- fechamento: guarda o retrato do mês a cada rodada (o último do mês é o resultado final) ----
const dirFech = path.join(__dirname, 'fechamentos'); fs.mkdirSync(dirFech, { recursive: true });
const usaMeta = profs.filter(p => p.pMes !== null).length >= 3;   // mesma regra da página: meta só vale com 3 ou mais metas
const porAtend = profs.filter(p => p.atend > 0).sort((a, b) => (usaMeta ? (b.pMes ?? -1) - (a.pMes ?? -1) : 0) || b.atend - a.atend);
const lojas = unidades.map(u => ({ nome: u.nome, cor: u.cor, atend: u.profs.reduce((s, p) => s + p.atend, 0) + (u.oc ? u.oc.atend : 0) })).sort((a, b) => b.atend - a.atend);
const melhorFid = profs.filter(p => p.fid !== null && p.fidCli >= 20).sort((a, b) => b.fid - a.fid)[0];
fs.writeFileSync(path.join(dirFech, MES + '.json'), JSON.stringify({
  mes: MES, salvo: agora.toISOString(), completo: !parcial,
  podio: porAtend.slice(0, 3).map(p => ({ id: p.id, nome: p.nome, unidade: p.unidade, cor: p.cor, atend: p.atend, pMes: p.pMes })),
  loja: lojas[0] || null, fid: melhorFid ? { nome: melhorFid.nome, unidade: melhorFid.unidade, fid: melhorFid.fid } : null
}));
const mAnt = new Date(agora.getFullYear(), agora.getMonth() - 1, 1), anterior = ler(path.join(dirFech, `${mAnt.getFullYear()}-${p2(mAnt.getMonth() + 1)}.json`));
for (const p of todos) { delete p._dias; delete p._nAntes; delete p._pMesAntes; delete p._fat; delete p._fatAntes; delete p._metaMes; delete p._sem; delete p._semAnt; }
for (const u of unidades) delete u._diasSem;
const diasRestam = restam + (agora.getDay() !== 0 ? 1 : 0);   // dias úteis que ainda faltam, contando hoje
const comMeta = profs.filter(p => p.pMes !== null);
const podio = (comMeta.length >= 3 ? comMeta.slice().sort((a, b) => b.pMes - a.pMes) : profs.slice().sort((a, b) => b.atend - a.atend)).slice(0, 3)
  .map(p => ({ nome: p.nome, unidade: p.unidade, cor: p.cor, valor: comMeta.length >= 3 ? p.pMes + '% da meta' : p.atend + ' atendimentos' }));
// "manter" (3º argumento): refaz o arquivo sem leitura nova do sistema, então conserva a hora da última leitura
// para a TV continuar avisando que os dados estão antigos.
const manter = process.argv[4] === 'manter', antigo = ler(outFile);
const out = {
  gerado: manter && antigo && antigo.gerado ? (process.env.GERADO || antigo.gerado) : agora.toISOString(), ultimoAtendimento: ultimo || null, mes: MES, hoje: HOJE,
  produtoFoco: cfg.produtoFoco || '', metaProdutoFoco: metaFoco, comboMeta: +cfg.comboMeta || 0,
  servicos: SERV.map(s => ({ id: s.id, nome: s.nome })),
  fid: unidades.every(u => u.fid !== null) ? taxa(todos) : null, metaFid: +cfg.metaFid || 0,
  recado: String(cfg.recadoTV || '').trim().slice(0, 160), linkAgenda: String(cfg.linkAgendamento || '').trim(),
  // o campeão do mês anterior só vai para a TV quando aquele mês fechou com as três lojas completas
  anterior: anterior && anterior.completo ? anterior : null,
  parcial, diasRestam, destaques,
  unidades, podio,
  produtos: Object.entries(prodGeral).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([n, q]) => ({ n, q }))
};
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(out));
console.log(JSON.stringify({ ok: true, profissionais: profs.length, documentos: docs.length, arquivo: outFile }));
