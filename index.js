// ==========================================
//          ⚡ DARK-BOTv2026 ⚡
//          Enterprise Core / Carlos-ofc
// ==========================================

const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { registerProcessErrorHandlers } = require('./errorNotifier');
const startBot = require('./main');

registerProcessErrorHandlers();

const MAX_COLS = 42;
const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const AUTO_CLEAN_INTERVAL_MS = 5 * 60 * 1000;

const RED = '\x1b[31m';
const BRIGHT_RED = '\x1b[91m';
const CYAN = '\x1b[36m';
const YELLOW = '\x1b[33m';
const GREEN = '\x1b[32m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';

function getCols() {
  const cols = process.stdout && typeof process.stdout.columns === 'number' && process.stdout.columns > 20
    ? process.stdout.columns
    : MAX_COLS;
  return Math.min(cols, MAX_COLS);
}

function centerLine(text, width, visibleLen) {
  const len = typeof visibleLen === 'number' ? visibleLen : text.length;
  const pad = Math.max(0, Math.floor((width - len) / 2));
  return `${' '.repeat(pad)}${text}`;
}

function showBanner() {
  const termCols = process.stdout && typeof process.stdout.columns === 'number' && process.stdout.columns > 20
    ? process.stdout.columns
    : MAX_COLS;
  const width = Math.min(termCols, MAX_COLS);

  if (process.stdout.isTTY) {
    process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
  } else {
    console.clear();
  }

  console.log(`${DIM}⚙️ PID #${process.pid} • Iniciando núcleo...${RESET}`);
  console.log(`${CYAN}$ [DARK-BOTv2026_CORE]${RESET}\n`);

  const frameTop = '╔══════════════════════════════════════╗';
  const frameBot = '╚══════════════════════════════════════╝';
  const artLines = [
    '║   █▀▄ ▄▀█ █▀█ █▄▀    █▄▄ █▀█ ▀█▀     ║',
    '║   █▄▀ █▀█ █▀▄ █▀▄    █▄█ █▄█  █      ║'
  ];

  const logoWidth = frameTop.length; // 40
  const centerWidth = Math.max(logoWidth, termCols);

  console.log(centerLine(`${RED}${frameTop}${RESET}`, centerWidth, logoWidth));
  for (const line of artLines) {
    console.log(centerLine(`${BRIGHT_RED}${BOLD}${line}${RESET}`, centerWidth, line.length));
  }
  console.log(centerLine(`${RED}${frameBot}${RESET}`, centerWidth, logoWidth));

  console.log('');
  console.log(centerLine(`${YELLOW}${BOLD}👑 carlos-ofc${RESET}`, centerWidth, 13));

  const sep = `${CYAN}${'─'.repeat(width)}${RESET}`;
  console.log(`\n${sep}`);
  console.log(`🧠 Core System ....... ${GREEN}[OK]${RESET}`);
  console.log(`📦 Build Version ..... ${CYAN}[v2026 1.0.7]${RESET}`);
  console.log(`🗄️  Database Sync ..... ${GREEN}[ONLINE]${RESET}`);
  console.log(`🔐 Session Restore ... ${GREEN}[SUCCESS]${RESET}`);
  console.log(`📱 WhatsApp Socket ... ${GREEN}[CONNECTED]${RESET}`);
  console.log(`🚀 Active Services ... ${YELLOW}[ALL]${RESET}`);
  console.log(`${sep}`);
}

function runCmd(cmd) {
  return new Promise((resolve, reject) => {
    exec(cmd, { cwd: process.cwd(), maxBuffer: 1024 * 1024 * 5 }, (err, stdout, stderr) => {
      if (err) return reject(err);
      resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

let isCheckingUpdate = false;

async function checkForUpdates() {
  if (isCheckingUpdate) return;
  isCheckingUpdate = true;

  const hasGitDir = fs.existsSync(path.join(process.cwd(), '.git'));
  if (!hasGitDir) {
    isCheckingUpdate = false;
    return;
  }

  try {
    await runCmd('git fetch origin main');
    const { stdout: localHash } = await runCmd('git rev-parse HEAD');
    const { stdout: remoteHash } = await runCmd('git rev-parse origin/main');

    if (localHash && remoteHash && localHash !== remoteHash) {
      console.log(`\n${YELLOW}${BOLD}🔄 [AUTO-UPDATE] Nueva versión detectada en origin/main. Aplicando cambios...${RESET}`);
      await runCmd('git pull origin main');

      const { stdout: changedFiles } = await runCmd(`git diff --name-only ${localHash} HEAD`);
      const packageChanged = changedFiles
        .split('\n')
        .map((f) => f.trim())
        .includes('package.json');

      if (packageChanged) {
        const pkgPath = path.join(process.cwd(), 'package.json');
        const updatedPkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        const baileysSpec = updatedPkg.dependencies && updatedPkg.dependencies['@whiskeysockets/baileys'];

        if (baileysSpec) {
          const cleanVersion = String(baileysSpec).replace(/^[\^~]/, '');
          console.log(`${YELLOW}${BOLD}📦 [AUTO-UPDATE] Instalando @whiskeysockets/baileys@${cleanVersion}...${RESET}`);
          await runCmd(`npm install @whiskeysockets/baileys@${cleanVersion} --save-exact --allow-git=all`);
        } else {
          console.log(`${YELLOW}${BOLD}📦 [AUTO-UPDATE] package.json actualizado. Sincronizando dependencias...${RESET}`);
          await runCmd('npm install --allow-git=all');
        }
      }

      console.log(`${GREEN}${BOLD}✅ [AUTO-UPDATE] Cambios aplicados. coloca "node index"...${RESET}`);
      process.exit(0);
    }
  } catch (err) {
    console.error(`\n${DIM}[AUTO-UPDATE] Sin cambios o error de red: ${err.message}${RESET}`);
  } finally {
    isCheckingUpdate = false;
  }
}

function startAutoUpdateWatcher() {
  checkForUpdates();
  setInterval(checkForUpdates, UPDATE_CHECK_INTERVAL_MS);
}

let autoCleanTimer = null;

function initAutoCleanOnce() {
  if (autoCleanTimer) return;

  autoCleanTimer = setInterval(() => {
    showBanner();
    const hora = new Date().toLocaleTimeString('es-VE', { hour12: false });
    console.log(`${DIM}🧹 Auto-clean ejecutado a las ${hora}${RESET}\n`);
  }, AUTO_CLEAN_INTERVAL_MS);

  if (typeof autoCleanTimer.unref === 'function') {
    autoCleanTimer.unref();
  }
}

showBanner();

startBot()
  .then(() => {
    initAutoCleanOnce();
    startAutoUpdateWatcher();
  })
  .catch((err) => {
    console.error(`\n${BRIGHT_RED}${BOLD}💥 [ERROR CRÍTICO] Fallo en el núcleo:${RESET}`, err);
  });
