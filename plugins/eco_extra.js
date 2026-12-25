const fs = require('fs');
const path = require('path');
const { BOT_SIGNATURE } = require('../config/botSignature');
const { estaRegistrado, obtenerSaldo, ajustarSaldo } = require('../lib/registro');

let robarMod = null;
try {
    robarMod = require('./robar');
} catch {
    robarMod = null;
}

const DB_DIR = path.join(__dirname, '..', 'database');
const CD_FILE = path.join(DB_DIR, 'eco_cooldowns.json');

const PRESAS_CAZA = [
    { nombre: 'Conejo', min: 5, max: 11, peso: 45 },
    { nombre: 'Venado', min: 14, max: 24, peso: 30 },
    { nombre: 'Jabalí', min: 22, max: 35, peso: 17 },
    { nombre: 'Lobo alfa', min: 40, max: 65, peso: 8 }
];

const CONTRATOS = [
    { titulo: 'Entrega exprés', pago: 18, bonoMax: 8 },
    { titulo: 'Auditoría de nodos', pago: 24, bonoMax: 12 },
    { titulo: 'Escolta de carga', pago: 30, bonoMax: 15 },
    { titulo: 'Limpieza de caché', pago: 15, bonoMax: 6 }
];

const LOTES_BACHAQUEO = [
    { item: 'Harina PAN + aceite', min: 12, max: 22, peso: 35 },
    { item: 'Cartón de huevos de patio', min: 18, max: 30, peso: 28 },
    { item: 'Combo de arroz, azúcar y café', min: 22, max: 38, peso: 20 },
    { item: 'Caja de leche en polvo (bachaqueada)', min: 30, max: 48, peso: 12 },
    { item: 'Paca de refresco frío de cola', min: 40, max: 62, peso: 5 }
];

function cargarCooldowns() {
    try {
        if (!fs.existsSync(CD_FILE)) return {};
        const data = JSON.parse(fs.readFileSync(CD_FILE, 'utf8'));
        return data && typeof data === 'object' ? data : {};
    } catch {
        return {};
    }
}

function guardarCooldowns(obj) {
    try {
        if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
        const tmp = `${CD_FILE}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
        fs.renameSync(tmp, CD_FILE);
    } catch (e) {
        console.error('[ECO_EXTRA CD]', e.message);
    }
}

function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickWeighted(items) {
    const total = items.reduce((acc, it) => acc + it.peso, 0);
    let r = Math.random() * total;
    for (const it of items) {
        r -= it.peso;
        if (r <= 0) return it;
    }
    return items[0];
}

function fmtTiempo(ms) {
    const s = Math.max(1, Math.ceil(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${r}s`;
    return `${r}s`;
}

function checkCd(cds, key, cdMs) {
    const ahora = Date.now();
    const prev = Number(cds[key]) || 0;
    if (ahora - prev < cdMs) return cdMs - (ahora - prev);
    return 0;
}

const COMANDOS_VALIDOS = new Set([
    'buscar', 'scavenge',
    'crimen', 'crime',
    'pescar', 'fish',
    'cofre', 'claim',
    'cazar', 'hunt',
    'limosna', 'beg',
    'invertir', 'flip',
    'contrato', 'mision',
    'bachaquear', 'bachaqueo'
]);

function resolverComando(rawText, m) {
    const candidatos = [
        m?.command,
        m?.cmd,
        rawText
    ];

    for (const item of candidatos) {
        if (!item) continue;
        const limpia = String(item).trim().replace(/^[./#!~-]+\s*/, '');
        const token = limpia.split(/\s+/)[0]?.toLowerCase();
        if (token && COMANDOS_VALIDOS.has(token)) {
            return token;
        }
    }
    return '';
}

module.exports = {
    command: [
        'buscar', 'scavenge',
        'crimen', 'crime',
        'pescar', 'fish',
        'cofre', 'claim',
        'cazar', 'hunt',
        'limosna', 'beg',
        'invertir', 'flip',
        'contrato', 'mision',
        'bachaquear', 'bachaqueo'
    ],
    help: ['buscar', 'crimen', 'pescar', 'cofre', 'cazar', 'limosna', 'invertir', 'contrato', 'bachaquear'],
    tags: ['economia'],

    async run(sock, senderNumber, m, args) {
        const jid = m?.chat || m?.key?.remoteJid;
        const userJid = m?.sender || m?.key?.participant || senderNumber;
        if (!jid || !userJid) return;

        const quoteOpt = m?.key ? { quoted: m } : {};
        const rawText = String(
            m?.text || m?.body || m?.message?.conversation || m?.message?.extendedTextMessage?.text || ''
        ).trim();
        const cmd = resolverComando(rawText, m);
        if (!cmd) return;

        if (robarMod && typeof robarMod.interceptarArrestado === 'function') {
            if (await robarMod.interceptarArrestado(sock, m)) return;
        }

        if (!(await estaRegistrado(userJid, sock))) {
            return await sock.sendMessage(jid, {
                text: `*[❗] Regístrate primero con *.reg Nombre.Edad* para usar la economía.*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const cds = cargarCooldowns();
        const bal = await obtenerSaldo(userJid, sock);
        const cartera = Number(bal?.coins) || 0;

        // 1. BUSCAR (10 min)
        if (cmd === 'buscar' || cmd === 'scavenge') {
            const key = `${userJid}:buscar`;
            const rest = checkCd(cds, key, 10 * 60 * 1000);
            if (rest) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Espera *${fmtTiempo(rest)}* para volver a buscar.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            cds[key] = Date.now();
            guardarCooldowns(cds);

            const roll = Math.random();
            if (roll < 0.15) {
                return await sock.sendMessage(jid, {
                    text: `🗑️ Revolviste todo y no encontraste nada útil.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            const monto = roll > 0.9 ? randInt(12, 20) : randInt(3, 10);
            const res = await ajustarSaldo(userJid, monto, 0, sock);
            return await sock.sendMessage(jid, {
                text:
                    `🔎 *BÚSQUEDA EXITOSA*\n` +
                    `• Ganaste: *+${monto.toFixed(2)} USDT*\n` +
                    `• Cartera: *${Number(res?.coins ?? cartera + monto).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // 2. PESCAR (20 min)
        if (cmd === 'pescar' || cmd === 'fish') {
            const key = `${userJid}:pescar`;
            const rest = checkCd(cds, key, 20 * 60 * 1000);
            if (rest) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Espera *${fmtTiempo(rest)}* para lanzar el anzuelo otra vez.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            cds[key] = Date.now();
            guardarCooldowns(cds);

            const r = Math.random();
            let captura = 'Bota vieja';
            let monto = 0;
            if (r >= 0.94) { captura = 'Cofre hundido'; monto = randInt(35, 55); }
            else if (r >= 0.72) { captura = 'Pargo dorado'; monto = randInt(12, 22); }
            else if (r >= 0.25) { captura = 'Tilapia'; monto = randInt(4, 10); }

            let saldoFinal = cartera;
            if (monto > 0) {
                const res = await ajustarSaldo(userJid, monto, 0, sock);
                saldoFinal = Number(res?.coins ?? cartera + monto);
            }
            return await sock.sendMessage(jid, {
                text:
                    `🎣 *PESCA*\n` +
                    `• Captura: *${captura}*\n` +
                    `• Ganancia: *+${monto.toFixed(2)} USDT*\n` +
                    `• Cartera: *${saldoFinal.toFixed(2)} USDT*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // 3. CRIMEN (45 min)
        if (cmd === 'crimen' || cmd === 'crime') {
            const key = `${userJid}:crimen`;
            const rest = checkCd(cds, key, 45 * 60 * 1000);
            if (rest) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Espera *${fmtTiempo(rest)}* para que baje el calor.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            cds[key] = Date.now();
            guardarCooldowns(cds);

            if (Math.random() < 0.55) {
                const pago = randInt(15, 50);
                const res = await ajustarSaldo(userJid, pago, 0, sock);
                return await sock.sendMessage(jid, {
                    text:
                        `🕶️ *GOLPE EXITOSO*\n` +
                        `• Botín: *+${pago.toFixed(2)} USDT*\n` +
                        `• Cartera: *${Number(res?.coins ?? cartera + pago).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const multa = Math.min(cartera, randInt(10, 30));
            const res = multa > 0 ? await ajustarSaldo(userJid, -multa, 0, sock) : { coins: cartera };
            return await sock.sendMessage(jid, {
                text:
                    `🚨 *TE ATRAPARON*\n` +
                    `• Multa (cartera): *-${multa.toFixed(2)} USDT*\n` +
                    `• Cartera: *${Number(res?.coins ?? cartera - multa).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // 4. COFRE SEMANAL (7 días)
        if (cmd === 'cofre' || cmd === 'claim') {
            const key = `${userJid}:cofre`;
            const rest = checkCd(cds, key, 7 * 24 * 60 * 60 * 1000);
            if (rest) {
                return await sock.sendMessage(jid, {
                    text: `🔒 Cofre disponible en *${fmtTiempo(rest)}*.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            cds[key] = Date.now();
            guardarCooldowns(cds);

            const bono = 100;
            const res = await ajustarSaldo(userJid, bono, 0, sock);
            return await sock.sendMessage(jid, {
                text:
                    `🧰 *COFRE SEMANAL*\n` +
                    `• Recompensa: *+${bono.toFixed(2)} USDT*\n` +
                    `• Cartera: *${Number(res?.coins ?? cartera + bono).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // 5. CAZAR (12 min)
        if (cmd === 'cazar' || cmd === 'hunt') {
            const key = `${userJid}:cazar`;
            const rest = checkCd(cds, key, 12 * 60 * 1000);
            if (rest) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Espera *${fmtTiempo(rest)}* para volver a cazar.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            cds[key] = Date.now();
            guardarCooldowns(cds);

            if (Math.random() < 0.2) {
                return await sock.sendMessage(jid, {
                    text: `🏹 Se te escapó la presa entre los árboles.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            const presa = pickWeighted(PRESAS_CAZA);
            const pago = randInt(presa.min, presa.max);
            const res = await ajustarSaldo(userJid, pago, 0, sock);
            return await sock.sendMessage(jid, {
                text:
                    `🎯 *CACERÍA*\n` +
                    `• Presa: *${presa.nombre}*\n` +
                    `• Pago: *+${pago.toFixed(2)} USDT*\n` +
                    `• Cartera: *${Number(res?.coins ?? cartera + pago).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // 6. LIMOSNA (3 min, solo si cartera < 10 USDT)
        if (cmd === 'limosna' || cmd === 'beg') {
            if (cartera >= 10) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Solo puedes pedir limosna si tienes menos de *10.00 USDT* en cartera.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            const key = `${userJid}:limosna`;
            const rest = checkCd(cds, key, 3 * 60 * 1000);
            if (rest) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Espera *${fmtTiempo(rest)}* para volver a pedir.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            cds[key] = Date.now();
            guardarCooldowns(cds);

            const ayuda = randInt(4, 10);
            const res = await ajustarSaldo(userJid, ayuda, 0, sock);
            return await sock.sendMessage(jid, {
                text:
                    `🤲 *LIMOSNA*\n` +
                    `• Recibiste: *+${ayuda.toFixed(2)} USDT*\n` +
                    `• Cartera: *${Number(res?.coins ?? cartera + ayuda).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // 7. INVERTIR (10 - 300 USDT, 2 min)
        if (cmd === 'invertir' || cmd === 'flip') {
            const monto = Number(args?.[0]);
            if (!Number.isFinite(monto) || monto < 10 || monto > 300) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Uso:* *.invertir <10-300>*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            if (cartera < monto) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Saldo insuficiente en cartera (${cartera.toFixed(2)} USDT).*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            const key = `${userJid}:invertir`;
            const rest = checkCd(cds, key, 2 * 60 * 1000);
            if (rest) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Espera *${fmtTiempo(rest)}* para otra inversión.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            cds[key] = Date.now();
            guardarCooldowns(cds);

            const gano = Math.random() < 0.48;
            const delta = gano ? Number((monto * 0.5).toFixed(2)) : -monto;
            const res = await ajustarSaldo(userJid, delta, 0, sock);
            return await sock.sendMessage(jid, {
                text:
                    `📈 *INVERSIÓN*\n` +
                    `• Capital: *${monto.toFixed(2)} USDT*\n` +
                    `• Resultado: *${gano ? `+${delta.toFixed(2)}` : delta.toFixed(2)} USDT*\n` +
                    `• Cartera: *${Number(res?.coins ?? cartera + delta).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // 8. CONTRATO / MISIÓN (35 min)
        if (cmd === 'contrato' || cmd === 'mision') {
            const key = `${userJid}:contrato`;
            const rest = checkCd(cds, key, 35 * 60 * 1000);
            if (rest) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Próximo contrato en *${fmtTiempo(rest)}*.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            cds[key] = Date.now();
            guardarCooldowns(cds);

            const c = CONTRATOS[randInt(0, CONTRATOS.length - 1)];
            const bono = Math.random() < 0.35 ? randInt(2, c.bonoMax) : 0;
            const totalPago = c.pago + bono;
            const res = await ajustarSaldo(userJid, totalPago, 0, sock);
            return await sock.sendMessage(jid, {
                text:
                    `📄 *CONTRATO COMPLETADO*\n` +
                    `• Misión: *${c.titulo}*\n` +
                    `• Pago: *+${totalPago.toFixed(2)} USDT*${bono > 0 ? ` (incluye +${bono} bono)` : ''}\n` +
                    `• Cartera: *${Number(res?.coins ?? cartera + totalPago).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // 9. BACHAQUEAR (25 min, estilo revendedor criollo)
        if (cmd === 'bachaquear' || cmd === 'bachaqueo') {
            const key = `${userJid}:bachaquear`;
            const rest = checkCd(cds, key, 25 * 60 * 1000);
            if (rest) {
                return await sock.sendMessage(jid, {
                    text: `⏳ La cola está trancada, espera *${fmtTiempo(rest)}* para bachaquear otra vez.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            cds[key] = Date.now();
            guardarCooldowns(cds);

            const roll = Math.random();
            if (roll < 0.25) {
                const multa = Math.min(cartera, randInt(8, 25));
                const res = multa > 0 ? await ajustarSaldo(userJid, -multa, 0, sock) : { coins: cartera };
                return await sock.sendMessage(jid, {
                    text:
                        `🚨 *¡CAYÓ LA FISCALIZACIÓN!*\n` +
                        `• Te decomisaron el lote y pagaste: *-${multa.toFixed(2)} USDT*\n` +
                        `• Cartera: *${Number(res?.coins ?? cartera - multa).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            if (roll < 0.37) {
                return await sock.sendMessage(jid, {
                    text: `💳 *SE CAYÓ EL PUNTO* y la gente se fue sin comprar. Cero ganancia esta vez.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const lote = pickWeighted(LOTES_BACHAQUEO);
            const ganancia = randInt(lote.min, lote.max);
            const res = await ajustarSaldo(userJid, ganancia, 0, sock);
            return await sock.sendMessage(jid, {
                text:
                    `🛒 *BACHAQUEO EXITOSO*\n` +
                    `• Lote: *${lote.item}*\n` +
                    `• Ganancia: *+${ganancia.toFixed(2)} USDT*\n` +
                    `• Cartera: *${Number(res?.coins ?? cartera + ganancia).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }
    }
};
