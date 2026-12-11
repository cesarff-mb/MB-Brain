#!/usr/bin/env node
// Gera brain/index.html: painel do MB Brain com o registro e o resultado do checador.
// Somente leitura nas ferramentas. Uso: node brain/build-html.js

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const HERE = __dirname;
const checkJson = execFileSync('node', [path.join(HERE, 'check.js'), '--json'], { encoding: 'utf8' });
const data = JSON.parse(checkJson);
const registry = JSON.parse(fs.readFileSync(path.join(HERE, 'registry.json'), 'utf8'));
const ROOT = path.resolve(HERE, '..');
const links = {};
for (const t of registry.tools) {
  const l = {};
  if (t.app) l.app = 'file://' + encodeURI(path.join(ROOT, t.app));
  if (/^cesarff-mb\/[\w.-]+$/.test(t.repo || '')) l.repo = 'https://github.com/' + t.repo;
  links[t.id] = l;
}
const rotinasCfg = JSON.parse(fs.readFileSync(path.join(HERE, 'rotinas.json'), 'utf8')).rotinas;
let execucoesCfg = {};
try { execucoesCfg = JSON.parse(fs.readFileSync(path.join(HERE, 'execucoes.json'), 'utf8')); } catch { /* sem execuções */ }
const donoDaRotina = {};
for (const t of registry.tools) for (const id of (t.tarefas || [])) donoDaRotina[id] = t.id;
const pastaResumos = 'file://' + encodeURI(path.join(HERE, 'resumos'));
const rotinas = rotinasCfg.map(r => {
  const dono = donoDaRotina[r.id];
  let link = dono && links[dono] ? (links[dono].app || links[dono].repo || null) : null;
  if (!link && /resumo|fechamento/.test(r.id)) link = pastaResumos;
  return { ...r, link, execucao: execucoesCfg[r.id] || null };
});
const resumosDir = path.join(HERE, 'resumos');
const resumos = fs.existsSync(resumosDir)
  ? fs.readdirSync(resumosDir).filter(f => f.endsWith('.md')).sort().reverse().map(f => ({ nome: f, texto: fs.readFileSync(path.join(resumosDir, f), 'utf8') }))
  : [];
const payload = JSON.stringify({ generatedAt: data.generatedAt, summary: data.summary, tools: data.tools, registry, links, rotinas, resumos }).replace(/</g, '\\u003c');

const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MB Brain</title>
<meta name="claude:search" content="Painel do MB Brain: visão geral de todas as ferramentas MB do Design System, com status, dono, repositório, agendamento, agentes, skills e pendências do checador. Filtros por status e busca por nome, dono ou agente. Layout de cards com destaque de cor por saúde.">
<style>
  :root {
    --bg: #f2f2f2; --card: #ffffff; --fg: #242424; --muted: #6f6f6f; --line: #e6e6e6; --line-strong: #cdcdcd;
    --accent: #6540df; --accent-soft: #ecedff; --chip: #f7f7f8;
    --ok: #1b7d00; --ok-soft: #e4f6d3; --warn: #836103; --warn-soft: #ffedbf; --err: #c11401; --err-soft: #ffe9e6; --info: #006ab4; --info-bg: #e5efff;
    --shadow: 0 1px 2px rgba(0,0,0,.06), 0 4px 16px rgba(0,0,0,.04);
    color-scheme: light;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      --bg: #141414; --card: #1e1e1e; --fg: #f2f2f2; --muted: #a8a8a8; --line: #2f2f2f; --line-strong: #494949;
      --accent: #a899ff; --accent-soft: #2a1d5c; --chip: #252525;
      --ok: #8fd96b; --ok-soft: #1d3313; --warn: #f2c94c; --warn-soft: #3a2f0b; --err: #ff8a7a; --err-soft: #3f1410; --info: #7cb8ff; --info-bg: #0e2a47;
      --shadow: none; color-scheme: dark;
    }
  }
  :root[data-theme="dark"] {
    --bg: #141414; --card: #1e1e1e; --fg: #f2f2f2; --muted: #a8a8a8; --line: #2f2f2f; --line-strong: #494949;
    --accent: #a899ff; --accent-soft: #2a1d5c; --chip: #252525;
    --ok: #8fd96b; --ok-soft: #1d3313; --warn: #f2c94c; --warn-soft: #3a2f0b; --err: #ff8a7a; --err-soft: #3f1410; --info: #7cb8ff; --info-bg: #0e2a47;
    --shadow: none; color-scheme: dark;
  }
  :root[data-theme="light"] { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 14px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; -webkit-font-smoothing: antialiased; }

  .topbar { background: var(--card); border-bottom: 1px solid var(--line); box-shadow: inset 0 3px 0 var(--accent); }
  .topbar .in { max-width: 1160px; margin: 0 auto; padding: 16px 24px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
  .brand { font-size: 18px; font-weight: 700; letter-spacing: -.01em; }
  .sub { font-size: 13px; color: var(--muted); margin-top: 2px; }
  .right { display: flex; align-items: center; gap: 12px; }
  .gen { font-size: 12px; color: var(--muted); }
  .iconbtn { width: 34px; height: 34px; border-radius: 10px; border: 1px solid var(--line); background: var(--card); color: var(--fg); font-size: 16px; cursor: pointer; }
  .iconbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  main { max-width: 1160px; margin: 0 auto; padding: 24px 24px 56px; position: relative; }

  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 22px; }
  .kpi { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px 18px; box-shadow: var(--shadow); }
  .kpi .n { font-size: 26px; font-weight: 700; letter-spacing: -.02em; }
  .kpi .l { color: var(--muted); font-size: 12px; margin-top: 2px; }
  .kpi.ok .n { color: var(--ok); } .kpi.warn .n { color: var(--warn); } .kpi.err .n { color: var(--err); }

  .toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin: 6px 0 16px; }
  .seg { display: inline-flex; background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 3px; }
  .seg button { border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 13px; padding: 6px 12px; border-radius: 7px; cursor: pointer; }
  .seg button.on { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
  input[type=search] { width: min(320px, 100%); padding: 9px 12px 9px 34px; border-radius: 10px; border: 1px solid var(--line); background: var(--card) no-repeat 11px center; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='m21 21-4.3-4.3'/%3E%3C/svg%3E"); color: var(--fg); font: inherit; }
  input[type=search]:focus, .seg button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 14px; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; box-shadow: var(--shadow); padding: 18px 18px 14px; position: relative; overflow: hidden; display: flex; flex-direction: column; }
  .card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--c, var(--ok)); }
  .top { display: flex; justify-content: space-between; gap: 10px; align-items: flex-start; }
  .name { font-size: 16px; font-weight: 650; letter-spacing: -.01em; }
  .pill { font-size: 11px; font-weight: 600; padding: 3px 9px; border-radius: 999px; background: var(--chip); color: var(--muted); white-space: nowrap; text-transform: capitalize; }
  .pill.ativa { background: var(--ok-soft); color: var(--ok); }
  .purpose { color: var(--muted); font-size: 13px; margin: 8px 0 12px; }
  .facts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 14px; font-size: 12px; margin-bottom: 12px; }
  .facts dt { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: .05em; }
  .facts dd { margin: 1px 0 0; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; word-break: break-all; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; }
  .tag { font-size: 11.5px; padding: 2px 8px; border-radius: 6px; background: var(--chip); color: var(--fg); font-family: ui-monospace, Menlo, monospace; }
  .tag.agent { background: var(--accent-soft); color: var(--accent); }
  details { margin-top: 12px; border-top: 1px dashed var(--line); padding-top: 10px; font-size: 12.5px; }
  summary { cursor: pointer; color: var(--muted); list-style: none; }
  summary::-webkit-details-marker { display: none; }
  summary::before { content: "▸ "; } details[open] summary::before { content: "▾ "; }
  ul.issues { margin: 8px 0 0; padding: 0; list-style: none; display: grid; gap: 6px; }
  ul.issues li { padding: 6px 10px; border-radius: 8px; font-size: 12px; }
  li.erro { background: var(--err-soft); color: var(--err); }
  li.aviso { background: var(--warn-soft); color: var(--warn); }
  li.info { background: var(--accent-soft); color: var(--info); }
  .clean { color: var(--ok); font-size: 12px; font-weight: 600; margin-top: 8px; }
  .empty { grid-column: 1 / -1; text-align: center; color: var(--muted); padding: 40px; background: var(--card); border: 1px dashed var(--line); border-radius: 14px; }

  .tlink { color: inherit; text-decoration: none; border-bottom: 1px solid var(--line); }
  .tlink:hover { color: var(--accent); border-color: var(--accent); }
  .card.warn { background: var(--warn-soft); border-color: var(--warn); }
  .card.err { background: var(--err-soft); border-color: var(--err); }
  .grid.list { grid-template-columns: 1fr; gap: 8px; }
  .lhead, .lrow { display: grid; grid-template-columns: minmax(220px, 2fr) 110px 130px minmax(170px, 1.4fr) minmax(170px, 1.4fr) minmax(130px, 1fr); gap: 12px; align-items: center; padding: 0 16px; }
  .lhead { font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); font-weight: 600; padding-bottom: 4px; }
  .lrow { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding-top: 12px; padding-bottom: 12px; position: relative; overflow: hidden; box-shadow: var(--shadow); }
  .lrow::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--c); }
  .lrow.warn { background: var(--warn-soft); border-color: var(--warn); }
  .lrow.err { background: var(--err-soft); border-color: var(--err); }
  .lrow .lp { color: var(--muted); font-size: 12px; margin-top: 2px; }
  .lrow .ln { font-weight: 600; }
  @media (max-width: 860px) { .lhead { display: none; } .lrow { grid-template-columns: 1fr 1fr; row-gap: 8px; } }
  .panels { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 26px; }
  .panel { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px 18px; box-shadow: var(--shadow); }
  .panel h3 { margin: 0 0 10px; font-size: 13px; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; font-weight: 600; }
  .panel .row { display: flex; justify-content: space-between; gap: 10px; padding: 7px 0; border-top: 1px solid var(--line); font-size: 13px; }
  .panel .row:first-of-type { border-top: 0; }
  .panel .row span:last-child { color: var(--muted); text-align: right; }
  .panel ul { margin: 0; padding-left: 18px; color: var(--muted); font-size: 13px; }
  .panel li { margin: 4px 0; }
  footer { text-align: center; color: var(--muted); font-size: 12px; margin-top: 28px; }
  @media (max-width: 860px) { .kpis { grid-template-columns: repeat(2, 1fr); } .panels { grid-template-columns: 1fr; } }
  @media (max-width: 480px) {
    main { padding: 16px 14px 40px; }
    .grid { grid-template-columns: 1fr; } .facts { grid-template-columns: 1fr; }
  }
</style>
</head>
<body>
<header class="topbar"><div class="in">
  <div><div class="brand">MB Brain</div><div class="sub">Visão geral das ferramentas, rotinas e resumos do MB</div></div>
  <div class="right"><span class="gen" id="gen"></span>
    <button class="iconbtn" id="theme" aria-label="Alternar tema claro ou escuro" title="Tema">◐</button></div>
</div></header>
<main>
  <nav class="seg" id="tabs" role="tablist" style="margin:0 0 18px">
    <button data-tab="ferramentas" class="on">Ferramentas</button>
    <button data-tab="rotinas">Rotinas</button>
    <button data-tab="resumos">Resumos</button>
  </nav>
  <section data-sec="ferramentas">
  <div class="kpis" id="kpis"></div>
  <div class="toolbar">
    <div class="seg" id="filters" role="tablist">
      <button data-f="all" class="on">Todas</button>
      <button data-f="ativa">Ativas</button>
      <button data-f="pendencia">Com pendências</button>
    </div>
    <div class="seg" id="view" role="group" aria-label="Modo de exibição"><button data-v="cards" class="on">Cards</button><button data-v="list">Lista</button></div>
    <input type="search" id="q" placeholder="Buscar por nome, dono, agente, skill…" aria-label="Buscar">
  </div>
  <div class="grid" id="grid"></div>
  <div class="panels">
    <div class="panel"><h3>Agentes</h3><div id="agents"></div></div>
    <div class="panel"><h3>Para revisar</h3><ul id="notes"></ul></div>
  </div>
  </section>
  <section data-sec="rotinas" hidden><div class="grid" id="rotinasGrid"></div></section>
  <section data-sec="resumos" hidden><div id="resumosBox"></div></section>
  <footer>Somente leitura · gerado por brain/build-html.js</footer>
</main>
<script id="brain-data" type="application/json">${payload}</script>
<script>
(function () {
  var D = JSON.parse(document.getElementById('brain-data').textContent);
  var store = {
    get: function (k, d) { try { return localStorage.getItem('mbbrain:' + k) || d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('mbbrain:' + k, v); } catch (e) {} }
  };
  function applyTheme(t) { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }
  applyTheme(store.get('theme', null));
  document.getElementById('theme').onclick = function () {
    var cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    var nx = cur === 'dark' ? 'light' : 'dark';
    applyTheme(nx); store.set('theme', nx);
  };
  var R = D.registry;
  var byId = {};
  R.tools.forEach(function (t) { byId[t.id] = t; });
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function level(r) {
    if (r.issues.some(function (i) { return i.level === 'erro'; })) return 'err';
    if (r.issues.some(function (i) { return i.level === 'aviso'; })) return 'warn';
    return 'ok';
  }
  var colors = { ok: 'var(--ok)', warn: 'var(--warn)', err: 'var(--err)' };
  var ativas = D.tools.filter(function (r) { return r.status === 'ativa'; }).length;
  var comPend = D.tools.filter(function (r) { return level(r) !== 'ok'; }).length;

  document.getElementById('gen').textContent = 'Atualizado em ' + new Date(D.generatedAt).toLocaleString('pt-BR');
  document.getElementById('kpis').innerHTML = [
    ['', D.summary.total, 'Ferramentas'],
    ['ok', ativas, 'Ativas'],
    ['warn', comPend, 'Com alguma pendência'],
    [D.summary.erros ? 'err' : 'ok', D.summary.erros, 'Erros']
  ].map(function (k) { return '<div class="kpi ' + k[0] + '"><div class="n">' + k[1] + '</div><div class="l">' + k[2] + '</div></div>'; }).join('');

  var agentesHtml = D.tools.filter(function (r) { return (byId[r.id].agents || []).length; }).map(function (r) {
    return '<div class="row"><span>' + esc(r.name) + '</span><span>' + byId[r.id].agents.map(esc).join(', ') + '</span></div>';
  }).join('');
  document.getElementById('agents').innerHTML = agentesHtml || '<div class="row"><span>Nenhum agente</span></div>';
  document.getElementById('notes').innerHTML = R.notas_para_revisar.length
    ? R.notas_para_revisar.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('')
    : '<li>Nada pendente.</li>';

  var filtro = 'all', termo = '';
  function visivel(r) {
    if (filtro === 'ativa' && r.status !== 'ativa') return false;
    if (filtro === 'pendencia' && level(r) === 'ok') return false;
    var t = byId[r.id];
    var hay = [r.name, r.id, t.owner, t.repo, t.agendamento, (t.agents || []).join(' '), (t.skills || []).join(' '), t.purpose].join(' ').toLowerCase();
    return !termo || hay.indexOf(termo) !== -1;
  }
  function card(r) {
    var t = byId[r.id];
    var lv = level(r);
    var tags = (t.agents || []).map(function (a) { return '<span class="tag agent">' + esc(a) + '</span>'; })
      .concat((t.skills || []).map(function (s) { return '<span class="tag">' + esc(s) + '</span>'; })).join('') || '<span class="tag">sem agente ou skill</span>';
    var issues = r.issues.length
      ? '<details><summary>' + r.issues.length + ' ponto(s) de atenção</summary><ul class="issues">' +
        r.issues.map(function (i) { return '<li class="' + i.level + '">' + esc(i.msg) + '</li>'; }).join('') + '</ul></details>'
      : '<div class="clean">✓ Sem pendências</div>';
    return '<article class="card ' + lv + '" style="--c:' + colors[lv] + '">' +
      '<div class="top"><div class="name">' + nome(r) + '</div><span class="pill ' + esc(r.status) + '">' + esc(r.status) + '</span></div>' +
      '<p class="purpose">' + esc(t.purpose || '') + '</p>' +
      '<dl class="facts">' +
        '<div><dt>Dono</dt><dd>' + esc(t.owner || '—') + '</dd></div>' +
        '<div><dt>Atualizado</dt><dd>' + esc(r.lastChange || '—') + '</dd></div>' +
        '<div style="grid-column:1/-1"><dt>Repositório</dt><dd class="mono">' + esc(t.repo || '—') + '</dd></div>' +
        '<div style="grid-column:1/-1"><dt>Agendamento</dt><dd>' + esc(r.agendamento) + '</dd></div>' +
      '</dl>' +
      '<div class="tags">' + tags + '</div>' +
      issues +
    '</article>';
  }
  function linha(r) {
    var t = byId[r.id];
    var lv = level(r);
    var n = r.issues.filter(function (i) { return i.level !== 'info'; }).length;
    var pend = n ? n + ' pendência(s)' : '✓ Sem pendências';
    return '<div class="lrow ' + lv + '" style="--c:' + colors[lv] + '">' +
      '<div><div class="ln">' + nome(r) + '</div><div class="lp">' + esc(t.purpose || '') + '</div></div>' +
      '<div><span class="pill ' + esc(r.status) + '">' + esc(r.status) + '</span></div>' +
      '<div>' + esc(t.owner || '—') + '</div>' +
      '<div class="mono">' + esc(t.repo || '—') + '</div>' +
      '<div>' + esc(r.agendamento) + '</div>' +
      '<div>' + pend + '</div>' +
      '</div>';
  }
  function nome(r) {
    var l = D.links[r.id] || {};
    var href = l.app || l.repo;
    return href ? '<a class="tlink" href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(r.name) + '</a>' : esc(r.name);
  }
  var view = 'cards';
  function render() {
    var lista = D.tools.filter(visivel);
    var grid = document.getElementById('grid');
    if (!lista.length) { grid.className = 'grid'; grid.innerHTML = '<div class="empty">Nenhuma ferramenta com esse filtro.</div>'; return; }
    if (view === 'list') {
      grid.className = 'grid list';
      grid.innerHTML = '<div class="lhead"><div>Ferramenta</div><div>Status</div><div>Dono</div><div>Repositório</div><div>Agendamento</div><div>Checagem</div></div>' + lista.map(linha).join('');
    } else {
      grid.className = 'grid';
      grid.innerHTML = lista.map(card).join('');
    }
  }
  document.getElementById('filters').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    filtro = b.getAttribute('data-f');
    Array.prototype.forEach.call(this.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
    render();
  });
  document.getElementById('q').addEventListener('input', function () { termo = this.value.trim().toLowerCase(); render(); });
  var ROT = D.rotinas || [], RES = D.resumos || [];
  document.getElementById('rotinasGrid').innerHTML = ROT.map(function (r) {
    var e = r.execucao;
    var st = !e ? '<span class="pill">sem registro</span>' : (e.status === 'ok' ? '<span class="pill ativa">ok</span>' : '<span class="pill" style="background:var(--err-soft);color:var(--err)">erro</span>');
    var quando = e ? new Date(e.ultima).toLocaleString('pt-BR') : '—';
    return '<article class="card"><div class="top"><div class="name">' + (r.link ? '<a class="tlink" href="' + esc(r.link) + '" target="_blank" rel="noopener">' + esc(r.titulo) + '</a>' : esc(r.titulo)) + '</div>' + st + '</div>' +
      '<p class="purpose">' + esc(r.horario) + '</p>' +
      '<dl class="facts"><div><dt>Última execução</dt><dd>' + esc(quando) + '</dd></div><div><dt>Resultado</dt><dd>' + esc(e ? (e.resumo || '—') : '—') + '</dd></div></dl></article>';
  }).join('') || '<div class="empty">Nenhuma rotina.</div>';
  document.getElementById('resumosBox').innerHTML = RES.length ? RES.map(function (x) {
    return '<details class="card" style="margin-bottom:10px"><summary style="cursor:pointer;font-weight:600">' + esc(x.nome) + '</summary>' +
      '<pre style="white-space:pre-wrap;font:13px/1.55 ui-sans-serif,system-ui,sans-serif;margin:12px 0 0">' + esc(x.texto) + '</pre></details>';
  }).join('') : '<div class="empty">Nenhum resumo ainda.</div>';
  document.getElementById('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    Array.prototype.forEach.call(this.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
    var alvo = b.getAttribute('data-tab');
    Array.prototype.forEach.call(document.querySelectorAll('[data-sec]'), function (sec) { sec.hidden = sec.getAttribute('data-sec') !== alvo; });
  });
  document.getElementById('view').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    view = b.getAttribute('data-v');
    Array.prototype.forEach.call(this.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
    render();
  });
  render();
})();
</script>
</body>
</html>
`;

fs.writeFileSync(path.join(HERE, 'index.html'), html);
console.log('Gerado: ' + path.join(HERE, 'index.html'));
