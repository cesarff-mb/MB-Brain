#!/usr/bin/env node
// MB Brain — checador somente leitura.
// Não altera nada: só lê registry.json e o sistema de arquivos e imprime um relatório.
// Uso: node brain/check.js [--json]

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const registry = JSON.parse(fs.readFileSync(path.join(__dirname, 'registry.json'), 'utf8'));
let execucoes = {};
try { execucoes = JSON.parse(fs.readFileSync(path.join(__dirname, 'execucoes.json'), 'utf8')); } catch { /* ainda sem execuções */ }
const STALE_DAYS = 30;
const asJson = process.argv.includes('--json');

function newestMtime(dir, depth = 2) {
  let newest = 0;
  const walk = (d, lvl) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      try {
        const m = fs.statSync(p).mtimeMs;
        if (m > newest) newest = m;
        if (e.isDirectory() && lvl < depth) walk(p, lvl + 1);
      } catch { /* ignora */ }
    }
  };
  walk(dir, 0);
  return newest || null;
}

function gitRemote(dir) {
  if (!fs.existsSync(path.join(dir, '.git'))) return null;
  try {
    return execFileSync('git', ['-C', dir, 'remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return null; }
}

// --novo "<nome>": checa duplicação antes de criar uma aplicação nova (somente leitura).
const novoIdx = process.argv.indexOf('--novo');
if (novoIdx !== -1) {
  const alvo = (process.argv[novoIdx + 1] || '').trim();
  if (!alvo) { console.error('Uso: node brain/check.js --novo "<nome da nova app>"'); process.exit(1); }
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const tokens = s => norm(s).split(' ').filter(t => t && !['mb', 'bravo', 'app', 'the', 'de', 'do', 'da'].includes(t));
  const alvoTok = tokens(alvo);
  const candidatos = [];
  const comparar = (origem, nomes) => {
    for (const n of nomes) {
      if (!n) continue;
      const nt = tokens(n);
      const comum = nt.filter(t => alvoTok.includes(t));
      const igual = norm(n) === norm(alvo) || norm(n).replace(/ /g, '') === norm(alvo).replace(/ /g, '');
      if (igual || (comum.length && comum.length >= Math.min(nt.length, alvoTok.length) / 1)) candidatos.push({ origem, nome: n, motivo: igual ? 'nome igual' : `palavras em comum: ${comum.join(', ')}` });
    }
  };
  for (const t of registry.tools) comparar(`registro (${t.id})`, [t.name, t.id, t.path, ...(t.aliases || [])]);
  try {
    const dirs = fs.readdirSync(ROOT, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'brain');
    comparar('pasta em MB/', dirs.map(d => d.name));
  } catch { /* ignora */ }
  try {
    const repos = JSON.parse(execFileSync('gh', ['repo', 'list', 'cesarff-mb', '--limit', '200', '--json', 'name'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    comparar('repo cesarff-mb', repos.map(r => r.name));
  } catch { console.log('(não foi possível listar os repos da org cesarff-mb; checagem parcial)'); }
  if (candidatos.length) {
    console.log(`Possíveis duplicações para "${alvo}":`);
    for (const c of candidatos) console.log(`- [${c.origem}] ${c.nome} — ${c.motivo}`);
    console.log('\nNão criar sem confirmar com o usuário: reaproveitar ou criar mesmo assim?');
    process.exit(2);
  }
  console.log(`Nenhuma duplicação encontrada para "${alvo}" no registro, em MB/ e na org cesarff-mb.`);
  process.exit(0);
}

const report = [];
const seenNames = new Map();

for (const t of registry.tools) {
  const issues = [];
  const dir = path.join(ROOT, t.path);
  const exists = fs.existsSync(dir);

  if (!exists) issues.push({ level: 'erro', msg: `pasta não encontrada: ${t.path}` });
  if (exists && !fs.existsSync(path.join(dir, 'README.md'))) issues.push({ level: 'aviso', msg: 'sem README.md' });

  if (!t.owner) issues.push({ level: 'aviso', msg: 'sem dono no registro' });
  if (!t.repo) issues.push({ level: 'aviso', msg: 'repositório não informado' });

  let lastChange = null;
  if (exists) {
    const m = fs.statSync(dir).mtimeMs; // só a pasta, sem ler arquivos (iCloud)
    if (m) {
      lastChange = new Date(m).toISOString().slice(0, 10);
      const days = (Date.now() - m) / 86400000;
      if (days > STALE_DAYS && t.status === 'ativa') issues.push({ level: 'aviso', msg: `sem alterações há ${Math.floor(days)} dias` });
    }
    const remote = gitRemote(dir);
    if (t.repo && remote === null) issues.push({ level: 'info', msg: 'pasta sem git local; repositório só no registro' });
  }

  // nomes duplicados (nome + aliases)
  for (const n of [t.name, ...(t.aliases || [])]) {
    const key = n.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').trim();
    if (seenNames.has(key)) issues.push({ level: 'aviso', msg: `nome parecido com "${seenNames.get(key)}"` });
    else seenNames.set(key, t.id);
  }

  // execuções das tarefas agendadas (gravadas por brain/registrar.js)
  for (const id of (t.tarefas || [])) {
    const e = execucoes[id];
    if (!e) issues.push({ level: 'info', msg: `tarefa ${id}: sem execução registrada` });
    else if (e.status === 'erro') issues.push({ level: 'aviso', msg: `tarefa ${id} falhou: ${e.resumo || 'sem detalhe'}` });
    else {
      const dias = (Date.now() - Date.parse(e.ultima)) / 86400000;
      if (dias > 3) issues.push({ level: 'aviso', msg: `tarefa ${id} sem execução há ${Math.floor(dias)} dias` });
    }
  }
  if (t.status === 'sem README' || t.status === 'em construção') issues.push({ level: 'info', msg: `status: ${t.status}` });

  report.push({ id: t.id, name: t.name, status: t.status, lastChange, agendamento: t.agendamento || '—', issues });
}

// agentes e skills que o registro cita sem ficha própria
const citadosSemFicha = registry.agents_sem_pasta_mapeada || [];

const summary = {
  total: report.length,
  erros: report.reduce((n, r) => n + r.issues.filter(i => i.level === 'erro').length, 0),
  avisos: report.reduce((n, r) => n + r.issues.filter(i => i.level === 'aviso').length, 0),
};

if (asJson) {
  console.log(JSON.stringify({ generatedAt: new Date().toISOString(), summary, tools: report, agentesSemPasta: citadosSemFicha }, null, 2));
} else {
  console.log(`MB Brain — checagem em ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`);
  console.log(`${summary.total} ferramentas · ${summary.erros} erro(s) · ${summary.avisos} aviso(s)\n`);
  for (const r of report) {
    const icon = r.issues.some(i => i.level === 'erro') ? '✖' : r.issues.some(i => i.level === 'aviso') ? '⚠' : '✔';
    console.log(`${icon} ${r.name}  [${r.status}]  última alteração: ${r.lastChange || '—'}`);
    console.log(`    agendamento: ${r.agendamento}`);
    for (const i of r.issues) console.log(`    - ${i.level}: ${i.msg}`);
  }
  console.log(`\nAgentes citados sem ficha mapeada: ${citadosSemFicha.join(', ')}`);
  if (registry.notas_para_revisar?.length) {
    console.log('\nPara revisar:');
    for (const n of registry.notas_para_revisar) console.log(`- ${n}`);
  }
}
