#!/usr/bin/env node
// Gera o resumo semanal do MB Brain: o que mudou nos repositórios nos últimos 7 dias,
// o resultado das tarefas agendadas e as sugestões a partir dos avisos do checador.
// Uso: node brain/resumo-semanal.js   → grava brain/resumos/AAAA-MM-DD.md
// Só lê; não publica nem altera os repositórios.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const registry = JSON.parse(fs.readFileSync(path.join(__dirname, 'registry.json'), 'utf8'));
let execucoes = {};
try { execucoes = JSON.parse(fs.readFileSync(path.join(__dirname, 'execucoes.json'), 'utf8')); } catch { /* sem execuções */ }
const checkJson = JSON.parse(execFileSync('node', [path.join(__dirname, 'check.js'), '--json'], { encoding: 'utf8' }));

const mensal = process.argv.includes("--mensal");
const hoje = new Date();
let desde, ate, data, titulo;
if (mensal) {
  // mês anterior completo (fechamento)
  const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
  const fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
  desde = ini.toISOString().slice(0, 10);
  ate = new Date(fim.getTime() + 86400000).toISOString().slice(0, 10);
  data = desde.slice(0, 7);
  titulo = "Fechamento mensal do MB Brain";
} else {
  data = hoje.toISOString().slice(0, 10);
  desde = new Date(hoje.getTime() - 7 * 86400000).toISOString().slice(0, 10);
  ate = null;
  titulo = "Resumo semanal do MB Brain";
}

function commitsDaSemana(dir) {
  if (!fs.existsSync(path.join(dir, '.git'))) return [];
  try {
    const args = ['-C', dir, 'log', `--since=${desde}`, '--pretty=format:%h|%ad|%s', '--date=short'];
    if (ate) args.push(`--until=${ate}`);
    const out = execFileSync('git', args, { encoding: 'utf8' }).trim();
    return out ? out.split('\n').map(l => { const [h, d, ...s] = l.split('|'); return { hash: h, data: d, msg: s.join('|') }; }) : [];
  } catch { return []; }
}

const linhas = [];
linhas.push(`# ${titulo}`);
linhas.push(`Período: ${desde} a ${ate ? new Date(Date.parse(ate)-86400000).toISOString().slice(0,10) : hoje.toISOString().slice(0,10)}\n`);

// 1. o que foi feito por ferramenta
linhas.push(`## O que foi feito no período`);
let algumCommit = false;
for (const t of registry.tools) {
  const commits = commitsDaSemana(path.join(ROOT, t.path));
  if (!commits.length) continue;
  algumCommit = true;
  linhas.push(`\n**${t.name}** (${commits.length} commit(s))`);
  for (const c of commits) linhas.push(`- ${c.data} · ${c.msg} (\`${c.hash}\`)`);
}
if (!algumCommit) linhas.push(`Nenhum commit nos repositórios nesta semana.`);

// 2. tarefas agendadas
linhas.push(`\n## Tarefas agendadas`);
const tarefas = [];
for (const t of registry.tools) for (const id of (t.tarefas || [])) tarefas.push({ id, ferramenta: t.name });
for (const { id, ferramenta } of tarefas) {
  const e = execucoes[id];
  if (!e) linhas.push(`- ${id} (${ferramenta}): **sem execução registrada**`);
  else {
    const icone = e.status === 'ok' ? 'ok' : '**ERRO**';
    linhas.push(`- ${id} (${ferramenta}): ${icone} em ${e.ultima.slice(0, 10)}${e.resumo ? ` · ${e.resumo}` : ''}`);
  }
}

// 3. sugestões a partir dos avisos do checador
linhas.push(`\n## Sugestões`);
const sugestoes = [];
for (const r of checkJson.tools) {
  for (const i of r.issues) {
    if (i.level === 'erro' || i.level === 'aviso') sugestoes.push(`- **${r.name}:** ${i.msg}`);
  }
}
const semExec = tarefas.filter(({ id }) => !execucoes[id]);
if (semExec.length) sugestoes.push(`- Confirmar a primeira execução de: ${semExec.map(s => s.id).join(', ')}.`);
linhas.push(sugestoes.length ? sugestoes.join('\n') : 'Nenhuma pendência nesta semana.');

// 4. métricas do período
const todos = [];
for (const t of registry.tools) for (const c of commitsDaSemana(path.join(ROOT, t.path))) todos.push({ ferramenta: t.name, ...c });
const porFerramenta = {};
for (const c of todos) porFerramenta[c.ferramenta] = (porFerramenta[c.ferramenta] || 0) + 1;
let novos = 0, alterados = 0, removidos = 0, rodadasDS = 0;
for (const c of todos) {
  const m = c.msg.match(/(\d+) novos?, (\d+) alterados?, (\d+) removidos?/i);
  if (m) { rodadasDS++; novos += +m[1]; alterados += +m[2]; removidos += +m[3]; }
}
const tarefasOk = tarefas.filter(({ id }) => execucoes[id] && execucoes[id].status === "ok").length;
const tarefasErro = tarefas.filter(({ id }) => execucoes[id] && execucoes[id].status === "erro").length;
const tarefasSem = tarefas.length - tarefasOk - tarefasErro;
const pendencias = { erro: 0, aviso: 0 };
for (const r of checkJson.tools) for (const i of r.issues) if (i.level in pendencias) pendencias[i.level]++;

linhas.push(`\n## Métricas`);
linhas.push(`- Commits no período: **${todos.length}** em ${Object.keys(porFerramenta).length} de ${registry.tools.length} ferramentas`);
for (const [nome, n] of Object.entries(porFerramenta).sort((a, b) => b[1] - a[1])) linhas.push(`  - ${nome}: ${n}`);
linhas.push(`- Checagens do DS Compare registradas: **${rodadasDS}** (novos: ${novos}, alterados: ${alterados}, removidos: ${removidos})`);
linhas.push(`- Tarefas agendadas: **${tarefasOk}** ok, **${tarefasErro}** com erro, **${tarefasSem}** sem registro`);
linhas.push(`- Pendências abertas no checador: **${pendencias.erro}** erro(s) e **${pendencias.aviso}** aviso(s)`);

const dirOut = path.join(__dirname, 'resumos');
fs.mkdirSync(dirOut, { recursive: true });
const arquivo = path.join(dirOut, `${mensal ? 'mensal-' : ''}${data}.md`);
fs.writeFileSync(arquivo, linhas.join('\n') + '\n');
console.log(`Resumo gravado: ${arquivo}`);
