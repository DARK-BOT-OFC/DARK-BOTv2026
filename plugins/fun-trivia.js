const fs = require('fs');
const path = require('path');
const { BOT_SIGNATURE } = require('../config/botSignature');
const { estaRegistrado, obtenerSaldo, ajustarSaldo } = require('../lib/registro');

const DB_DIR = path.join(__dirname, '..', 'database');
const STATE_FILE = path.join(DB_DIR, 'trivia_state.json');

const MAX_USOS = 3;
const COOLDOWN_MS = 15 * 60 * 1000;
const TIEMPO_TRIVIA_MS = 2 * 60 * 1000;
const PREMIO_USDT = 15;
const PENALIZACION_USDT = 10;

const PREGUNTAS_TRIVIA = [
    { id: 1, q: '¿Cuánto es 15 * 4?', a: ['60', 'sesenta'] },
    { id: 2, q: '¿En qué año se lanzó el primer iPhone?', a: ['2007'] },
    { id: 3, q: 'Capital de Venezuela:', a: ['caracas'] },
    { id: 4, q: '¿Cuántos bits tiene un byte?', a: ['8', 'ocho'] },
    { id: 5, q: 'Planeta más grande del sistema solar:', a: ['jupiter', 'júpiter'] },
    { id: 6, q: '¿Cuántos segundos tiene una hora?', a: ['3600'] },
    { id: 7, q: 'Lenguaje base de Node.js:', a: ['javascript', 'js'] },
    { id: 8, q: '¿Cuánto es la raíz cuadrada de 144?', a: ['12', 'doce'] },
    { id: 9, q: '¿En qué año llegó el ser humano a la Luna?', a: ['1969'] },
    { id: 10, q: 'Elemento químico con símbolo Fe:', a: ['hierro'] },
    { id: 11, q: '¿Cuántos continentes habitados se suelen contar?', a: ['6', 'seis'] },
    { id: 12, q: 'Puerto estándar de HTTP:', a: ['80'] },
    { id: 13, q: '¿Quién escribió "Cien años de soledad"?', a: ['gabriel garcia marquez', 'garcia marquez', 'gabo'] },
    { id: 14, q: '¿Cuánto es 2 elevado a la 8?', a: ['256'] },
    { id: 15, q: 'Océano más grande de la Tierra:', a: ['pacifico', 'pacífico', 'el pacifico', 'el pacífico'] },
    { id: 16, q: '¿Qué significa HTML?', a: ['hypertext markup language'] },
    { id: 17, q: 'Capital de Japón:', a: ['tokio', 'tokyo'] },
    { id: 18, q: '¿Cuántos lados tiene un hexágono?', a: ['6', 'seis'] },
    { id: 19, q: 'Gas más abundante en la atmósfera terrestre:', a: ['nitrogeno', 'nitrógeno'] },
    { id: 20, q: '¿En qué año cayó el Muro de Berlín?', a: ['1989'] },
    { id: 21, q: 'Protocolo seguro de navegación web:', a: ['https'] },
    { id: 22, q: 'Metal líquido a temperatura ambiente:', a: ['mercurio'] },
    { id: 23, q: '¿Cuánto es 100 - 37?', a: ['63', 'sesenta y tres'] },
    { id: 24, q: 'Autor de "Don Quijote de la Mancha":', a: ['miguel de cervantes', 'cervantes'] },
    { id: 25, q: '¿Cuál es el río más largo de Sudamérica?', a: ['amazonas', 'el amazonas'] },
    { id: 26, q: 'Elemento químico con símbolo Au:', a: ['oro'] },
    { id: 27, q: '¿Cuántos planetas hay en el sistema solar?', a: ['8', 'ocho'] },
    { id: 28, q: 'País con mayor extensión territorial del mundo:', a: ['rusia'] },
    { id: 29, q: '¿Cuánto es 9 * 9?', a: ['81', 'ochenta y uno'] },
    { id: 30, q: '¿Qué significa SQL?', a: ['structured query language'] },
    { id: 31, q: 'Símbolo químico del agua:', a: ['h2o'] },
    { id: 32, q: 'Capital de Argentina:', a: ['buenos aires'] },
    { id: 33, q: '¿En qué año empezó la Segunda Guerra Mundial?', a: ['1939'] },
    { id: 34, q: 'Órgano más grande del cuerpo humano:', a: ['piel', 'la piel'] },
    { id: 35, q: '¿Cuántos días tiene un año bisiesto?', a: ['366'] },
    { id: 36, q: 'Puerto estándar de HTTPS:', a: ['443'] },
    { id: 37, q: 'Satélite natural de la Tierra:', a: ['luna', 'la luna'] },
    { id: 38, q: '¿Quién pintó "La noche estrellada"?', a: ['vincent van gogh', 'van gogh'] },
    { id: 39, q: '¿Cuánto es 12 * 12?', a: ['144'] },
    { id: 40, q: 'Lenguaje principal para estilos en la web:', a: ['css'] },
    { id: 41, q: 'Capital de Colombia:', a: ['bogota', 'bogotá'] },
    { id: 42, q: '¿Cuántos huesos tiene un adulto humano aprox.?', a: ['206'] },
    { id: 43, q: 'Planeta conocido como el planeta rojo:', a: ['marte'] },
    { id: 44, q: '¿Qué significa RAM?', a: ['random access memory'] },
    { id: 45, q: 'País donde nació el fútbol moderno (según historia):', a: ['inglaterra', 'reino unido'] },
    { id: 46, q: '¿Cuánto es 25% de 200?', a: ['50', 'cincuenta'] },
    { id: 47, q: 'Gas que respiran las plantas para fotosíntesis:', a: ['dioxido de carbono', 'dióxido de carbono', 'co2'] },
    { id: 48, q: 'Capital de España:', a: ['madrid'] },
    { id: 49, q: '¿En qué año se fundó Google?', a: ['1998'] },
    { id: 50, q: 'Consola doméstica de Sony sucesora de PS4:', a: ['ps5', 'playstation 5'] },
    { id: 51, q: '¿Qué significan las siglas CPU?', a: ['central processing unit', 'unidad central de procesamiento'] },
    { id: 52, q: 'Capital de Italia:', a: ['roma'] },
    { id: 53, q: '¿Cuánto es 7 * 8?', a: ['56', 'cincuenta y seis'] },
    { id: 54, q: 'Elemento químico con símbolo O:', a: ['oxigeno', 'oxígeno'] },
    { id: 55, q: '¿En qué año se hundió el Titanic?', a: ['1912'] },
    { id: 56, q: '¿Cuál es el animal terrestre más rápido?', a: ['guepardo', 'chita', 'el guepardo'] },
    { id: 57, q: 'Capital de México:', a: ['ciudad de mexico', 'cdmx'] },
    { id: 58, q: '¿Cuántos minutos tiene una hora?', a: ['60', 'sesenta'] },
    { id: 59, q: 'Sistema operativo de código abierto con un pingüino como mascota:', a: ['linux'] },
    { id: 60, q: '¿Cuál es la montaña más alta del mundo sobre el nivel del mar?', a: ['everest', 'monte everest'] },
    { id: 61, q: 'Capital de Brasil:', a: ['brasilia'] },
    { id: 62, q: '¿Cuántos lados tiene un pentágono?', a: ['5', 'cinco'] },
    { id: 63, q: '¿En qué año terminó la Segunda Guerra Mundial?', a: ['1945'] },
    { id: 64, q: 'Elemento químico con símbolo Na:', a: ['sodio'] },
    { id: 65, q: '¿Qué significan las siglas GPU?', a: ['graphics processing unit', 'unidad de procesamiento grafico'] },
    { id: 66, q: 'Capital de Francia:', a: ['paris', 'parís'] },
    { id: 67, q: '¿Cuánto es 10 elevado a la 3?', a: ['1000', 'mil'] },
    { id: 68, q: 'Instrumento que mide la temperatura:', a: ['termometro', 'termómetro'] },
    { id: 69, q: '¿Quién pintó "La Mona Lisa"?', a: ['leonardo da vinci', 'da vinci'] },
    { id: 70, q: 'Moneda oficial de Japón:', a: ['yen', 'el yen'] },
    { id: 71, q: '¿Qué significa USB?', a: ['universal serial bus'] },
    { id: 72, q: 'Capital de Chile:', a: ['santiago', 'santiago de chile'] },
    { id: 73, q: '¿Cuántos colores tiene el arcoíris tradicional?', a: ['7', 'siete'] },
    { id: 74, q: 'Planeta más cercano al Sol:', a: ['mercurio'] },
    { id: 75, q: '¿Cuál es el mamífero más grande del mundo?', a: ['ballena azul', 'la ballena azul'] },
    { id: 76, q: '¿Qué comando de Git se usa para subir cambios al repositorio remoto?', a: ['git push', 'push'] },
    { id: 77, q: 'Capital de Perú:', a: ['lima'] },
    { id: 78, q: '¿Cuánto es 144 / 12?', a: ['12', 'doce'] },
    { id: 79, q: '¿Qué órgano bombea la sangre en el cuerpo humano?', a: ['corazon', 'corazón', 'el corazon'] },
    { id: 80, q: '¿En qué país se encuentran las pirámides de Giza?', a: ['egipto'] },
    { id: 81, q: 'Puerto estándar de SSH:', a: ['22'] },
    { id: 82, q: 'Capital de Alemania:', a: ['berlin', 'berlín'] },
    { id: 83, q: '¿Cuánto es 6 * 9?', a: ['54', 'cincuenta y cuatro'] },
    { id: 84, q: '¿Qué planeta tiene anillos más visibles?', a: ['saturno'] },
    { id: 85, q: '¿En qué deporte se usa un bate y una pelota de 9 entradas?', a: ['beisbol', 'béisbol', 'baseball'] },
    { id: 86, q: 'Capital de Portugal:', a: ['lisboa'] },
    { id: 87, q: '¿Cuántos segundos tiene un minuto?', a: ['60', 'sesenta'] },
    { id: 88, q: 'Elemento químico con símbolo Ag:', a: ['plata'] },
    { id: 89, q: '¿Qué compañía creó el sistema operativo Android?', a: ['google'] },
    { id: 90, q: '¿Cuál es el ave más grande del mundo (no voladora)?', a: ['avestruz', 'el avestruz'] },
    { id: 91, q: 'Capital de Ecuador:', a: ['quito'] },
    { id: 92, q: '¿Cuánto es 200 / 4?', a: ['50', 'cincuenta'] },
    { id: 93, q: '¿Qué significa JSON?', a: ['javascript object notation'] },
    { id: 94, q: 'País conocido como "la tierra del sol naciente":', a: ['japon', 'japón'] },
    { id: 95, q: '¿Cuántos lados tiene un octágono?', a: ['8', 'ocho'] },
    { id: 96, q: 'Videojuego de Rockstar protagonizado por Arthur Morgan:', a: ['red dead redemption 2', 'rdr2'] },
    { id: 97, q: '¿Qué gas necesitan los humanos para vivir?', a: ['oxigeno', 'oxígeno'] },
    { id: 98, q: 'Capital de Uruguay:', a: ['montevideo'] },
    { id: 99, q: '¿Cuánto es 11 * 11?', a: ['121'] },
    { id: 100, q: '¿En qué año se lanzó WhatsApp?', a: ['2009'] }
];

const activasTrivia = global._darkTrivia || (global._darkTrivia = new Map());

function cargarEstado() {
    try {
        if (!fs.existsSync(STATE_FILE)) return { users: {}, usadasGlobal: [] };
        const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
        return {
            users: data?.users && typeof data.users === 'object' ? data.users : {},
            usadasGlobal: Array.isArray(data?.usadasGlobal) ? data.usadasGlobal : []
        };
    } catch {
        return { users: {}, usadasGlobal: [] };
    }
}

function guardarEstado(estado) {
    try {
        if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
        const tmp = `${STATE_FILE}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(estado, null, 2), 'utf8');
        fs.renameSync(tmp, STATE_FILE);
    } catch (e) {
        console.error('[TRIVIA STATE]', e.message);
    }
}

function normalizarTexto(str = '') {
    return String(str)
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

function fmtTiempo(ms) {
    const s = Math.max(1, Math.ceil(ms / 1000));
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m > 0) return `${m}m ${r}s`;
    return `${r}s`;
}

function tomarPreguntaSinRepetir(estado, userJid) {
    const userEntry = estado.users[userJid] || { usos: [], bloqueadoHasta: 0 };
    const usadasUsuario = new Set(Array.isArray(userEntry.usadas) ? userEntry.usadas : []);
    const usadasGlobal = new Set(estado.usadasGlobal);

    let disponibles = PREGUNTAS_TRIVIA.filter(
        (p) => !usadasUsuario.has(p.id) && !usadasGlobal.has(p.id)
    );

    if (disponibles.length === 0) {
        estado.usadasGlobal = [];
        disponibles = PREGUNTAS_TRIVIA.filter((p) => !usadasUsuario.has(p.id));
    }

    if (disponibles.length === 0) {
        userEntry.usadas = [];
        disponibles = [...PREGUNTAS_TRIVIA];
    }

    const elegida = disponibles[Math.floor(Math.random() * disponibles.length)];
    userEntry.usadas = [...new Set([...(userEntry.usadas || []), elegida.id])];
    estado.usadasGlobal = [...new Set([...estado.usadasGlobal, elegida.id])];
    estado.users[userJid] = userEntry;

    return elegida;
}

module.exports = {
    command: ['trivia', 'responder'],
    help: ['trivia'],
    tags: ['economia', 'juegos'],

    async run(sock, senderNumber, m, args) {
        const jid = m?.chat || m?.key?.remoteJid;
        const userJid = m?.sender || m?.key?.participant || senderNumber;
        if (!jid || !userJid) return;

        const quoteOpt = m?.key ? { quoted: m } : {};
        const rawText = String(
            m?.text || m?.body || m?.message?.conversation || m?.message?.extendedTextMessage?.text || ''
        ).trim();
        const token = rawText.replace(/^[./#!~-]+\s*/, '').split(/\s+/)[0]?.toLowerCase();
        const cmd = (token === 'responder' || token === 'trivia') ? token : 'trivia';

        if (!(await estaRegistrado(userJid, sock))) {
            return await sock.sendMessage(jid, {
                text: `*[❗] Regístrate primero con *.reg Nombre.Edad* para usar la economía.*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const estado = cargarEstado();
        const ahora = Date.now();

        if (cmd === 'trivia') {
            const actual = activasTrivia.get(jid);
            if (actual && ahora - actual.ts < TIEMPO_TRIVIA_MS) {
                return await sock.sendMessage(jid, {
                    text: `❓ Ya hay una trivia activa: *${actual.q}*\nResponde con *.responder <tu respuesta>*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const userEntry = estado.users[userJid] || { usos: [], bloqueadoHasta: 0, usadas: [] };
            if (userEntry.bloqueadoHasta && ahora < userEntry.bloqueadoHasta) {
                const rest = userEntry.bloqueadoHasta - ahora;
                return await sock.sendMessage(jid, {
                    text: `⏳ Ya usaste tus *${MAX_USOS}* trivias. Espera *${fmtTiempo(rest)}* para volver a usarla.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const usosVigentes = (userEntry.usadas || []).length ? (userEntry.timestamps || []).filter((t) => ahora - t < COOLDOWN_MS) : [];
            if (usosVigentes.length >= MAX_USOS) {
                userEntry.bloqueadoHasta = usosVigentes[0] + COOLDOWN_MS;
                estado.users[userJid] = userEntry;
                guardarEstado(estado);
                return await sock.sendMessage(jid, {
                    text: `⏳ Ya usaste tus *${MAX_USOS}* trivias. Espera *${fmtTiempo(userEntry.bloqueadoHasta - ahora)}* para volver a usarla.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const pregunta = tomarPreguntaSinRepetir(estado, userJid);
            const timestamps = [...usosVigentes, ahora];
            userEntry.timestamps = timestamps;
            if (timestamps.length >= MAX_USOS) {
                userEntry.bloqueadoHasta = timestamps[0] + COOLDOWN_MS;
            }
            estado.users[userJid] = userEntry;
            guardarEstado(estado);

            activasTrivia.set(jid, {
                id: pregunta.id,
                q: pregunta.q,
                a: pregunta.a,
                autor: userJid,
                ts: ahora
            });

            const restantes = Math.max(0, MAX_USOS - timestamps.length);
            return await sock.sendMessage(jid, {
                text:
                    `🧠 *TRIVIA USDT*\n${pregunta.q}\n\n` +
                    `• Intentos restantes antes de pausa: *${restantes}/${MAX_USOS}*\n` +
                    `• Responde con *.responder <respuesta>* (+${PREMIO_USDT} USDT / -${PENALIZACION_USDT} USDT si fallas)\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        if (cmd === 'responder') {
            const actual = activasTrivia.get(jid);
            if (!actual || ahora - actual.ts > TIEMPO_TRIVIA_MS) {
                activasTrivia.delete(jid);
                return await sock.sendMessage(jid, {
                    text: `*[❗] No hay trivia activa. Usa *.trivia* para iniciar una.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const resp = normalizarTexto(Array.isArray(args) ? args.join(' ') : '');
            const ok = actual.a.some((ans) => normalizarTexto(ans) === resp);
            if (!ok) {
                const bal = await obtenerSaldo(userJid, sock);
                const cartera = Number(bal?.coins) || 0;
                const multa = Math.min(cartera, PENALIZACION_USDT);
                let saldoFinal = cartera;

                if (multa > 0) {
                    const res = await ajustarSaldo(userJid, -multa, 0, sock);
                    saldoFinal = Number(res?.coins ?? cartera - multa);
                }

                return await sock.sendMessage(jid, {
                    text:
                        `❌ *Incorrecto*\n` +
                        `• Penalización: *-${multa.toFixed(2)} USDT*\n` +
                        `• Cartera: *${saldoFinal.toFixed(2)} USDT*\n` +
                        `• Intenta de nuevo con *.responder <respuesta>*.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            activasTrivia.delete(jid);
            const bal = await obtenerSaldo(userJid, sock);
            const cartera = Number(bal?.coins) || 0;
            const res = await ajustarSaldo(userJid, PREMIO_USDT, 0, sock);

            return await sock.sendMessage(jid, {
                text:
                    `✅ *¡CORRECTO!*\n` +
                    `• Premio: *+${PREMIO_USDT.toFixed(2)} USDT*\n` +
                    `• Cartera: *${Number(res?.coins ?? cartera + PREMIO_USDT).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }
    }
};
