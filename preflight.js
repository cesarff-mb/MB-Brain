#!/usr/bin/env node
// Checagem antes de uma tarefa agendada rodar.
// Uso: node brain/preflight.js <id-da-ferramenta>   (ex.: workbench)
// Sai com código 0 se pode rodar, 1 se deve parar. Só lê; não altera nada.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const registry = JSON.parse(fs.readFileSync(path.join(__dirname, 'registry.json'), 'utf8'));
const id = process.argv[2];
const tool = registry.tools.find(t => t.id === id || t.path === id);
if (!tool) { console.error(`Ferramenta "${id}" não está no registro.`); process.exit(1); }

const erros = [];
const avisos = [];
const dir = path.join(ROOT, tool.path);

// 1. pasta existe
if (!fs.existsSync(dir)) erros.push(`pasta não encontrada: ${tool.path}`);

// 2. nenhum arquivo só na nuvem (iCloud/OneDrive)
if (fs.existsSync(dir)) {
  try {
    const out = execFileSync('sh', ['-c', `find "${dir}" -type f -not -path '*/node_modules/*' -print0 | xargs -0 ls -lO 2>/dev/null | grep -c dataless || true`], { encoding: 'utf8' }).trim();
    const n = parseInt(out, 10) || 0;
    if (n > 0) erros.push(`${n} arquivo(s) ainda só na nuvem; baixe a pasta antes de rodar`);
  } catch { avisos.push('não foi possível verificar arquivos na nuvem'); }
}

// 3. repositório: remote bate com o registro e não há alterações pendentes
const isGit = fs.existsSync(path.join(dir, '.git'));
if (isGit && tool.repo && /^cesarff-mb\/[\w.-]+$/.test(tool.repo)) {
  try {
    const remote = execFileSync('git', ['-C', dir, 'remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
    if (!remote.includes(tool.repo)) erros.push(`remote ${remote} não bate com ${tool.repo}`);
  } catch { erros.push('repositório sem remote origin'); }
  try {
    const st = execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' }).trim();
    if (st) avisos.push(`${st.split('\n').length} alteração(ões) local(is) ainda não enviadas`);
  } catch { avisos.push('não foi possível ler o status do Git'); }
}

const ok = erros.length === 0;
console.log(`${ok ? 'PODE RODAR' : 'PARAR'} · ${tool.name}`);
for (const e of erros) console.log(`  ✖ ${e}`);
for (const a of avisos) console.log(`  ⚠ ${a}`);
process.exit(ok ? 0 : 1);
