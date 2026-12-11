#!/usr/bin/env node
// Registra o resultado de uma execução de tarefa agendada em brain/execucoes.json.
// Uso: node brain/registrar.js <taskId> <ok|erro> "<resumo curto>"

const fs = require('fs');
const path = require('path');

const [taskId, status, ...resumo] = process.argv.slice(2);
if (!taskId || !['ok', 'erro'].includes(status)) {
  console.error('Uso: node brain/registrar.js <taskId> <ok|erro> "<resumo curto>"');
  process.exit(1);
}

const file = path.join(__dirname, 'execucoes.json');
let dados = {};
try { dados = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* primeiro registro */ }

dados[taskId] = {
  ultima: new Date().toISOString(),
  status,
  resumo: resumo.join(' ').slice(0, 300),
};
fs.writeFileSync(file, JSON.stringify(dados, null, 2) + '\n');
console.log(`Registrado: ${taskId} → ${status}`);
