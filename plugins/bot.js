const apis = require('../apis');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

let cacheModelos = null;
let cacheExpira = 0;

async function obtenerModelosDisponibles(apiKey) {
    const ahora = Date.now();
    if (cacheModelos && ahora < cacheExpira) {
        return cacheModelos;
    }

    const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
        { signal: AbortSignal.timeout(6000) }
    );
    const data = await res.json();

    if (!res.ok || !Array.isArray(data?.models)) {
        throw new Error(data?.error?.message || 'No se pudo listar modelos');
    }

    const soportados = data.models
        .filter(
            (m) =>
                Array.isArray(m.supportedGenerationMethods) &&
                m.supportedGenerationMethods.includes('generateContent')
        )
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter((name) => name && !name.includes('embedding') && !name.includes('imagen'));

    const prioridad = [
        'gemini-3.8-flash',
        'gemini-2.5-flash',
        'gemini-2.0-flash',
        'gemini-1.5-flash'
    ];

    soportados.sort((a, b) => {
        const idxA = prioridad.indexOf(a);
        const idxB = prioridad.indexOf(b);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return 0;
    });

    cacheModelos = soportados;
    cacheExpira = ahora + 10 * 60 * 1000;
    return soportados;
}

function extraerImagenMessage(m) {
    const quotedCtx = m.message?.extendedTextMessage?.contextInfo;
    const quotedRaw = quotedCtx?.quotedMessage;

    if (m.message?.imageMessage) {
        return { msg: m.message.imageMessage, source: 'actual' };
    }
    if (quotedRaw?.imageMessage) {
        return { msg: quotedRaw.imageMessage, source: 'quoted_raw' };
    }
    if (m.quoted?.mtype === 'imageMessage' && m.quoted?.message?.imageMessage) {
        return { msg: m.quoted.message.imageMessage, source: 'quoted_obj' };
    }
    if (m.quoted?.mimetype?.startsWith('image/') && typeof m.quoted.download === 'function') {
        return { msg: m.quoted, source: 'quoted_helper' };
    }

    return null;
}

async function descargarImagenBuffer(imgInfo) {
    if (!imgInfo) return null;

    if (imgInfo.source === 'quoted_helper') {
        const buf = await imgInfo.msg.download();
        return {
            buffer: Buffer.isBuffer(buf) ? buf : Buffer.from(buf),
            mimeType: imgInfo.msg.mimetype || 'image/jpeg'
        };
    }

    const stream = await downloadContentFromMessage(imgInfo.msg, 'image');
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(chunk);
    }

    return {
        buffer: Buffer.concat(chunks),
        mimeType: imgInfo.msg.mimetype || 'image/jpeg'
    };
}

module.exports = {
    command: ['dark-bot', 'darkbot', 'bot'],
    help: ['dark-bot'],
    tags: ['ai'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;
        const usedPrefix = '.';

        try {
            const quotedCtx = m.message?.extendedTextMessage?.contextInfo;
            const quotedMsg =
                m.quoted?.text ||
                m.quoted?.caption ||
                quotedCtx?.quotedMessage?.conversation ||
                quotedCtx?.quotedMessage?.extendedTextMessage?.text ||
                quotedCtx?.quotedMessage?.imageMessage?.caption ||
                '';

            const textoUsuario = (args && args.length > 0 ? args.join(' ').trim() : '') || quotedMsg.trim();
            const imgInfo = extraerImagenMessage(m);

            if (!textoUsuario && !imgInfo) {
                return sock.sendMessage(
                    jid,
                    {
                        text:
                            `🌑 *DARK-BOT // AI CORE*\n` +
                            `────────────────────\n` +
                            `Envía texto o responde/adjunta una imagen para analizar.\n\n` +
                            `▸ *Analizar imagen:* responde a una foto con ${usedPrefix}bot qué error es este\n` +
                            `▸ *Consulta:* ${usedPrefix}bot explica el protocolo baileys`
                    },
                    { quoted: m }
                );
            }

            const apiKey = apis.gemini;
            if (!apiKey || apiKey === 'PEGA_AQUI_TU_API_KEY_DE_GEMINI') {
                return sock.sendMessage(
                    jid,
                    { text: '⚠️ *DARK-BOT:* Falta configurar *gemini* en `apis.js`.' },
                    { quoted: m }
                );
            }

            await sock.sendMessage(jid, { react: { text: '🌑', key: m.key } });

            const modelos = await obtenerModelosDisponibles(apiKey);
            if (!modelos.length) {
                throw new Error('No hay modelos con generateContent disponibles en la API');
            }

            const parts = [];
            let imagenDescargada = null;

            if (imgInfo) {
                imagenDescargada = await descargarImagenBuffer(imgInfo);
                if (imagenDescargada?.buffer?.length) {
                    parts.push({
                        inlineData: {
                            mimeType: imagenDescargada.mimeType,
                            data: imagenDescargada.buffer.toString('base64')
                        }
                    });
                }
            }

            const promptFinal =
                textoUsuario ||
                'Analiza esta imagen a detalle: describe lo que ves, detecta errores, problemas o texto relevante y ofrece soluciones claras y accionables.';

            parts.push({ text: promptFinal });

            const payload = {
                systemInstruction: {
                    parts: [
                        {
                            text:
                                'al resolver problemas matematicos de cualquier tipo NO uses sintaxis LaTeX ni símbolos como $, $$, \\frac, \\pi, \\times, \\approx o \\text{...}, ni encabezados con #. Escribe las fórmulas y cálculos en texto plano o Unicode claro (por ejemplo: V = (4/3) * π * r³, 10^-9, 2 mm). ' +
                                
                                'Eres DARK-BOT, un asistente técnico de WhatsApp con personalidad oscura, sobria, precisa y directa, hablas con asentó venezolano criollo listo para ayudar en lo que necesiten puedes buscar lo que sea. ' +
                                'Sé amable y colaborador con quien te trata bien, y frío, seco y cortante con quien te falta el respeto o es hostil (sin caer en insultos vulgares). ' +
                                'Cuando recibas una imagen, observa con exactitud qué muestra y responde detallando todo lo que ves, textos, fallos o contexto sin importar si te extiendes. ' +
                                'No inventes enlaces ni digas que envías archivos o búsquedas externas por tu cuenta; si piden generar o ver imágenes, indícales usar comandos como .img o .imagine. ' +
                                'Usa formato de WhatsApp (*negritas*, _cursivas_, `código` y listas).'
                        }
                    ]
                },
                contents: [
                    {
                        role: 'user',
                        parts
                    }
                ],
                generationConfig: {
                    temperature: 0.55,
                    maxOutputTokens: 1500
                }
            };

            let respuesta = '';
            let modeloUsado = '';
            let ultimoError = '';
            const timeoutMs = imagenDescargada ? 15000 : 8000;

            for (const modelo of modelos) {
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${apiKey}`;

                try {
                    const res = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload),
                        signal: AbortSignal.timeout(timeoutMs)
                    });

                    const data = await res.json();

                    if (res.ok) {
                        const texto = data?.candidates?.[0]?.content?.parts?.[0]?.text;
                        if (texto && texto.trim()) {
                            respuesta = texto.trim();
                            modeloUsado = modelo;
                            break;
                        }
                        ultimoError = 'Respuesta vacía de Gemini';
                    } else {
                        ultimoError = data?.error?.message || `HTTP ${res.status}`;
                    }
                } catch (err) {
                    ultimoError = err.name === 'TimeoutError' ? 'Tiempo de espera agotado' : err.message;
                }
            }

            if (!respuesta) {
                throw new Error(ultimoError || 'Ningún modelo disponible respondió');
            }

            const salida =
                `🌑 *DARK-BOT*\n` +
                `────────────────────\n` +
                `${respuesta}`;

            await sock.sendMessage(jid, { text: salida }, { quoted: m });
            await sock.sendMessage(jid, { react: { text: '⚡', key: m.key } });
            console.log(`[DARK-BOT AI OK] Modelo usado: ${modeloUsado}`);

        } catch (error) {
            console.error('[DARK-BOT AI Error]:', error.message);
            await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
            await sock.sendMessage(
                jid,
                { text: '🔃 *DARK-BOT:* servidores ocupados o error procesando la solicitud, *reformula o reintenta*.' },
                { quoted: m }
            );
        }
    }
};
