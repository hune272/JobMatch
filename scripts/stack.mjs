// pnpm stack:up / stack:down: the whole app in Docker, with clear messages when something is
// missing. Works on Windows, macOS, Linux and in CI.
//   pnpm stack:up            # api, worker, web, MongoDB, Redis, Mailpit (+ Ollama unless AI_PROVIDER=mock)
//   pnpm stack:down
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const action = process.argv[2] ?? 'up';
const fail = (msg) => {
  console.error(`\n${msg}\n`);
  process.exit(1);
};
const run = (args, opts = {}) =>
  spawnSync('docker', args, { cwd: root, stdio: 'inherit', ...opts }).status ?? 1;

if (spawnSync('docker', ['--version'], { stdio: 'ignore' }).error) {
  fail(
    'Docker nu e instalat. Instalează Docker Desktop: https://www.docker.com/products/docker-desktop/',
  );
}
if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
  fail(
    "Docker nu rulează. Pornește Docker Desktop, așteaptă 'Engine running', apoi rulează din nou.",
  );
}

const envFile = process.env.JOBMATCH_ENV_FILE ?? resolve(root, '.env');
if (!existsSync(envFile)) {
  fail(`Lipsește ${envFile}. Rulează întâi scripts\\setup.ps1 (sau copiază .env.example în .env).`);
}
const env = Object.fromEntries(
  readFileSync(envFile, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim()]),
);
const ollama = (process.env.AI_PROVIDER ?? env.AI_PROVIDER ?? 'ollama') !== 'mock';
const compose = ['compose', '-f', 'infra/docker/docker-compose.yml', '--profile', 'app'];
if (ollama) compose.push('--profile', 'ollama');

// Down takes Ollama too: a stopped container left on the removed network would break the next start.
if (action === 'down') process.exit(run([...compose, '--profile', 'ollama', 'down']));

console.log(
  `Construiesc și pornesc aplicația în Docker${ollama ? ' (cu Ollama)' : ' (AI mock)'}...`,
);
if (run([...compose, 'up', '-d', '--build', '--wait']) !== 0) {
  fail(
    'Pornirea a eșuat. Vezi: docker compose -f infra/docker/docker-compose.yml --profile app logs',
  );
}

if (ollama) {
  const models = [env.OLLAMA_LLM_MODEL || 'qwen2.5:7b', env.OLLAMA_EMBED_MODEL || 'bge-m3'];
  const list = spawnSync('docker', ['exec', 'jobmatch-ollama-1', 'ollama', 'list'], {
    encoding: 'utf8',
  }).stdout;
  for (const m of models) {
    if (!list?.includes(m.replace(/:latest$/, ''))) {
      console.log(`Descarc modelul ${m} (o singură dată, câțiva GB)...`);
      if (run(['exec', 'jobmatch-ollama-1', 'ollama', 'pull', m]) !== 0) {
        fail(`Nu am putut descărca ${m}. Verifică internetul și spațiul pe disc.`);
      }
    }
  }
  console.log(
    `Ollama: modelele ${models.join(', ')} sunt prezente (pe CPU primul CV durează 3–6 minute).`,
  );
}

console.log(`
Gata.
  Aplicația: http://localhost:8080
  E-mailuri: http://localhost:8025 (Mailpit)
  Oprire:    pnpm stack:down`);
