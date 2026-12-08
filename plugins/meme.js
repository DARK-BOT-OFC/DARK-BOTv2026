const sigModule = require('../config/botSignature');
const BOT_SIGNATURE =
    (typeof sigModule === 'string' && sigModule) ||
    sigModule?.BOT_SIGNATURE ||
    sigModule?.default ||
    '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';

const FRASES = {
    rap: [
        { text: 'La mente es un arma de doble filo: o te construye un imperio o te levanta su propia cárcel.', author: 'Canserbero' },
        { text: 'No es lo mismo estar solo que sentirse vacío rodeado de gente que no suma.', author: 'Canserbero' },
        { text: 'El tiempo no perdona a los que esperan que las cosas caigan del cielo sin mover un dedo.', author: 'Hip-Hop Real' },
        { text: 'A veces el silencio dice más que mil versos tirados al aire sin rumbo.', author: 'Underground' },
        { text: 'No se trata de cuántas veces caigas al suelo, sino de con qué hambre te levantas del polvo.', author: 'Rap Conciencia' },
        { text: 'Los que hoy te critican desde la grada mañana pedirán entrada para ver tu jugada.', author: 'Underground' },
        { text: 'Hay cicatrices que no duelen, pero te recuerdan exactamente en quién no volver a confiar.', author: 'Verso Crudo' },
        { text: 'Cuando la noche pesa y la mente no calla, escribir o crear es la única terapia.', author: 'Rap Nocturno' },
        { text: 'No vendo humo ni compro promesas baratas; cada paso lo respaldo con lo que hago.', author: 'Realidad' },
        { text: 'El orgullo te mantiene de pie cuando las ganas te dicen que tires la toalla.', author: 'Hip-Hop Real' },
        { text: 'Muchos hablan de lealtad como si supieran pronunciarla cuando la cosa se pone fea.', author: 'Verso Crudo' },
        { text: 'No nacimos con corona, pero aprendimos a forjarla a golpe de constancia.', author: 'Rap Conciencia' },
        { text: 'El ruido de la envidia es el aplauso favorito de quien va un paso adelante.', author: 'Underground' },
        { text: 'Quien domina su propia cabeza no le teme a ninguna tormenta de afuera.', author: 'Rap Nocturno' },
        { text: 'La tinta no miente y la memoria tampoco; todo vuelve en su debido momento.', author: 'Realidad' }
    ],
    motivacion: [
        { text: 'No presumas lo que estás construyendo; deja que el resultado hable cuando ya esté firme.', author: 'DARK-BOT' },
        { text: 'La constancia en silencio siempre supera al ruido de quien empieza con fuerza y se apaga rápido.', author: 'DARK-BOT' },
        { text: 'Cada caída enseña dónde pisar la próxima vez, siempre que no te quedes tirado mirando el suelo.', author: 'DARK-BOT' },
        { text: 'Disciplina es hacer lo que toca incluso cuando no tienes ganas ni aplausos.', author: 'DARK-BOT' },
        { text: 'Si el plan no funciona, cambia el plan, pero jamás renuncies a la meta.', author: 'Mentalidad' },
        { text: 'Nadie va a venir a rescatarte ni a hacer el trabajo por ti; levántate y haz que pase.', author: 'Enfoque' },
        { text: 'Los días pesados son los que realmente separan a los que sueñan de los que logran.', author: 'DARK-BOT' },
        { text: 'Aprende a trabajar en silencio; el éxito no necesita anuncios previos.', author: 'Mentalidad' },
        { text: 'Un 1% mejor cada día parece poco hoy, pero en un año te vuelve irreconocible.', author: 'Enfoque' },
        { text: 'No midas tu avance con el reloj de otro; cada proceso tiene su propia velocidad.', author: 'DARK-BOT' },
        { text: 'El miedo es solo una señal de que estás saliendo de lo cómodo hacia algo más grande.', author: 'Mentalidad' },
        { text: 'Convierte la rabia, el cansancio y las dudas en combustible para seguir empujando.', author: 'Enfoque' },
        { text: 'Quien tiene un porqué claro aguanta cualquier cómo por difícil que parezca.', author: 'DARK-BOT' },
        { text: 'Haz hoy lo que otros no quieren hacer, para vivir mañana como otros no pueden.', author: 'Mentalidad' },
        { text: 'Tu única competencia real es la versión tuya de ayer.', author: 'Enfoque' }
    ],
    reflexion: [
        { text: 'No todo el que sonríe cerca es amigo, ni todo el que guarda silencio es tu enemigo.', author: 'Reflexión' },
        { text: 'Aprender a soltar a tiempo también es una forma de cuidar tu paz mental.', author: 'Reflexión' },
        { text: 'La prisa hace tropiezos; la calma permite ver detalles que otros pasan por alto.', author: 'Reflexión' },
        { text: 'Lo que hoy te pesa y te enseña, mañana será la historia que cuentes con orgullo.', author: 'Reflexión' },
        { text: 'A veces perder algo que creías necesitar es la mayor suerte que te puede pasar.', author: 'Vida' },
        { text: 'Madurar es entender que no tienes que responder a cada provocación ni explicar cada decisión.', author: 'Mente Fría' },
        { text: 'La gente te trata exactamente como tú les permites que te traten.', author: 'Reflexión' },
        { text: 'No busques respuestas en quienes nunca han tenido el valor de hacerse las preguntas.', author: 'Vida' },
        { text: 'El tiempo no cura nada por sí solo; lo que cura es lo que decides hacer con ese tiempo.', author: 'Mente Fría' },
        { text: 'Quien mucho se justifica, algo intenta ocultar o algo no tiene claro.', author: 'Reflexión' },
        { text: 'A veces el mayor acto de amor propio es alejarte sin hacer escándalo.', author: 'Vida' },
        { text: 'No confundas estar ocupado con estar avanzando; moverse en círculos también cansa.', author: 'Mente Fría' },
        { text: 'Las acciones pequeñas repetidas a diario revelan más que cualquier discurso bonito.', author: 'Reflexión' },
        { text: 'Cuando cambias la forma en que miras las cosas, las cosas que miras empiezan a cambiar.', author: 'Vida' },
        { text: 'La paz no se negocia con nadie; donde hay caos constante, ahí no es.', author: 'Mente Fría' }
    ],
    calle: [
        { text: 'Respeto se gana con hechos, no con palabras infladas cuando nadie está mirando.', author: 'Calle' },
        { text: 'En el camino se conoce quién camina contigo y quién solo estaba de paso por conveniencia.', author: 'Calle' },
        { text: 'Perfil bajo, mente fría y paso firme: no hace falta anunciar cada jugada.', author: 'Calle' },
        { text: 'Quien conoce el barro no se asusta cuando llueve, solo ajusta el paso.', author: 'Calle' },
        { text: 'Aquí nadie regala nada; lo que tienes es porque lo sudaste o lo peleaste.', author: 'Códigos' },
        { text: 'El que habla de más en la mesa es el primero que desaparece cuando llega la cuenta.', author: 'Calle' },
        { text: 'Ojos abiertos, boca cerrada y oídos atentos; así se sobrevive en cualquier terreno.', author: 'Códigos' },
        { text: 'No confundas humildad con debilidad, porque el golpe de vuelta siempre duele el doble.', author: 'Calle' },
        { text: 'La lealtad no se pide ni se compra; o se tiene en la sangre o no existe.', author: 'Códigos' },
        { text: 'Mientras unos pierden tiempo contando pasos ajenos, otros ya llegaron a la meta.', author: 'Calle' },
        { text: 'Un verdadero pana te corrige en privado y te respalda en público.', author: 'Códigos' },
        { text: 'El lobo no pierde el sueño por lo que opinen las ovejas.', author: 'Calle' },
        { text: 'Quien te traiciona una vez lo vuelve a hacer apenas le convenga el precio.', author: 'Códigos' },
        { text: 'Menos bulto y más acción; la calle sabe quién es quién sin necesidad de presentación.', author: 'Calle' },
        { text: 'Cuando no había nada en el plato es cuando se vio quiénes eran los reales.', author: 'Códigos' }
    ],
    sarcasmo: [
        { text: 'No es que me caigas mal, es que mi paciencia tiene límite diario y ya lo gastaste.', author: 'DARK-BOT Sarcasmo' },
        { text: 'Qué bonito cuando la gente opina de tu vida sin tener ni la suya medio ordenada.', author: 'Humor Negro' },
        { text: 'Te daría la razón, pero entonces estaríamos los dos equivocados.', author: 'DARK-BOT Sarcasmo' },
        { text: 'Algunos tienen tanta suerte que si lloviera sopa saldrían a la calle con un tenedor.', author: 'Ironía' },
        { text: 'No estoy ignorando a nadie, solo estoy en modo ahorro de energía mental.', author: 'DARK-BOT Sarcasmo' },
        { text: 'Me encanta cuando me cuentan un secreto que ya sabía desde la semana pasada.', author: 'Ironía' },
        { text: 'Si la envidia diera fiebre, más de uno viviría con 40 grados todo el año.', author: 'Humor Negro' },
        { text: 'No soy antipático, simplemente selecciono bien a quién le regalo cinco minutos de mi vida.', author: 'DARK-BOT Sarcasmo' },
        { text: 'Qué casualidad que los que más consejos dan son los que peores decisiones toman.', author: 'Ironía' },
        { text: 'Mi nivel de interés en ese drama es tan bajo que necesita lupa para verse.', author: 'Humor Negro' },
        { text: 'Sigue hablando a mis espaldas, que desde ahí atrás se ve clarito cómo avanzo.', author: 'DARK-BOT Sarcasmo' },
        { text: 'Hay gente que debería venir con botón de silencio integrado.', author: 'Ironía' },
        { text: 'Aplausos para los que desaparecen cuando hay problemas y vuelven cuando todo está resuelto.', author: 'Humor Negro' },
        { text: 'No es flojera, es eficiencia energética aplicada al descanso.', author: 'DARK-BOT Sarcasmo' },
        { text: 'Si el karma tuviera servicio express, varios andarían pidiendo disculpas hoy mismo.', author: 'Ironía' }
    ],
    gaming: [
        { text: 'Si encuentras enemigos en el camino es porque vas en la dirección correcta del mapa.', author: 'Gamer Mindset' },
        { text: 'No importa cuántas veces caigas en la partida; mientras quede una vida, sigue jugando.', author: 'Gamer Mindset' },
        { text: 'El lag no perdona, pero el que sabe jugar se adapta hasta con 300 de ping.', author: 'DARK-BOT Gaming' },
        { text: 'Subir de nivel en la vida es igual que en los juegos: toca farmear duro antes del jefe final.', author: 'Gamer Mindset' },
        { text: 'Un buen equipo no es el que nunca falla, sino el que cubre al compañero cuando recarga.', author: 'DARK-BOT Gaming' },
        { text: 'No gastes munición en objetivos que no valen ni la experiencia.', author: 'Gamer Mindset' },
        { text: 'La diferencia entre un novato y un veterano es cuántas veces perdió antes de dominar el control.', author: 'DARK-BOT Gaming' },
        { text: 'Guarda la partida antes de tomar decisiones impulsivas a las 3 de la mañana.', author: 'Gamer Mindset' },
        { text: 'Cuando el jefe final parece imposible, es porque todavía no has leído bien su patrón.', author: 'DARK-BOT Gaming' },
        { text: 'Mejor solo con buen aim que mal acompañado regando puntos.', author: 'Gamer Mindset' },
        { text: 'La vida no tiene botón de reinicio, así que juega cada ronda como si fuera la última.', author: 'DARK-BOT Gaming' },
        { text: 'El verdadero pro no presume su rango; lo demuestra apenas empieza la ronda.', author: 'Gamer Mindset' },
        { text: 'Si el juego se pone difícil, no bajes la dificultad: sube tu nivel.', author: 'DARK-BOT Gaming' },
        { text: 'Un buen loot no sirve de nada si no sabes posicionarte en el mapa.', author: 'Gamer Mindset' },
        { text: 'A veces toca campear en silencio, analizar el mapa y atacar en el segundo exacto.', author: 'DARK-BOT Gaming' }
    ],
    desamor: [
        { text: 'Lo que más duele no es el adiós, sino darte cuenta de que diste todo por alguien que daba migajas.', author: 'Desamor' },
        { text: 'No perdiste a alguien que te amaba; te libraste de alguien que solo fingía hacerlo.', author: 'Realidad' },
        { text: 'El desinterés también es una respuesta, y suele ser la más honesta de todas.', author: 'Desamor' },
        { text: 'Quien realmente te quiere en su vida hace espacio, no excusas.', author: 'Realidad' },
        { text: 'A veces extrañas el recuerdo de lo que creías que era, no a la persona que realmente fue.', author: 'Desamor' },
        { text: 'No ruegues atención donde claramente ya no eres prioridad.', author: 'Realidad' },
        { text: 'Cerrar ciclos duele unos días, pero quedarte donde no te valoran duele toda la vida.', author: 'Desamor' },
        { text: 'Cuando alguien te muestra con hechos que no le importas, créele a la primera.', author: 'Realidad' },
        { text: 'El corazón tarda en entender lo que la cabeza ya vio hace rato.', author: 'Desamor' },
        { text: 'No vuelvas a escribirle a quien te dejó en visto cuando más lo necesitabas.', author: 'Realidad' },
        { text: 'La mejor venganza después de una decepción es volver a brillar sin mirar atrás.', author: 'Desamor' },
        { text: 'Quien juega a perderte merece quedarse exactamente sin ti.', author: 'Realidad' },
        { text: 'Nunca te sientas mal por haber sido sincero con alguien que no supo valorarlo.', author: 'Desamor' },
        { text: 'El silencio después de una despedida dice todo lo que faltó por decir.', author: 'Realidad' },
        { text: 'Aprender a estar bien solo te vuelve inmune a cualquier compañía barata.', author: 'Desamor' }
    ]
};

const ULTIMAS_POR_CHAT = new Map();

function normalizarCategoria(input = '') {
    const clean = String(input)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    if (!clean) return 'todas';
    if (['rap', 'hiphop', 'hip-hop', 'can', 'canserbero'].includes(clean)) return 'rap';
    if (['motivacion', 'motivar', 'exito', 'meta'].includes(clean)) return 'motivacion';
    if (['reflexion', 'reflexionar', 'vida', 'mente'].includes(clean)) return 'reflexion';
    if (['calle', 'real', 'barrio', 'codigos'].includes(clean)) return 'calle';
    if (['sarcasmo', 'sarcastica', 'ironia', 'humor'].includes(clean)) return 'sarcasmo';
    if (['gaming', 'gamer', 'juego', 'juegos'].includes(clean)) return 'gaming';
    if (['desamor', 'amor', 'triste', 'sad'].includes(clean)) return 'desamor';
    return null;
}

function elegirFraseSinRepetir(jid, categoriaSolicitada) {
    let pool = [];

    if (categoriaSolicitada && categoriaSolicitada !== 'todas' && FRASES[categoriaSolicitada]) {
        pool = FRASES[categoriaSolicitada].map((item) => ({
            ...item,
            category: categoriaSolicitada
        }));
    } else {
        for (const [cat, items] of Object.entries(FRASES)) {
            for (const item of items) {
                pool.push({ ...item, category: cat });
            }
        }
    }

    const historial = ULTIMAS_POR_CHAT.get(jid) || [];
    const disponibles = pool.filter((item) => !historial.includes(item.text));
    const candidatos = disponibles.length > 0 ? disponibles : pool;

    const elegida = candidatos[Math.floor(Math.random() * candidatos.length)];

    historial.push(elegida.text);
    if (historial.length > 25) {
        historial.shift();
    }
    ULTIMAS_POR_CHAT.set(jid, historial);

    return elegida;
}

module.exports = {
    command: ['frase', 'frases'],
    help: ['frase [rap | motivacion | reflexion | calle | sarcasmo | gaming | desamor]'],
    tags: ['fun'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;
        const rawArg = Array.isArray(args) ? args.join(' ').trim() : '';
        const cat = normalizarCategoria(rawArg);

        if (cat === null) {
            return await sock.sendMessage(jid, {
                text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                      `│ 💬 *Categorías de .frase*\n` +
                      `│ • \`.frase\` *(aleatoria entre +100)*\n` +
                      `│ • \`.frase rap\`\n` +
                      `│ • \`.frase motivacion\`\n` +
                      `│ • \`.frase reflexion\`\n` +
                      `│ • \`.frase calle\`\n` +
                      `│ • \`.frase sarcasmo\`\n` +
                      `│ • \`.frase gaming\`\n` +
                      `│ • \`.frase desamor\`\n` +
                      `╰─────────────────▰\n` +
                      `${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        const item = elegirFraseSinRepetir(jid, cat);
        const etiquetaCat = item.category.charAt(0).toUpperCase() + item.category.slice(1);

        const mensaje = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                        `│ 💬 *Frase (${etiquetaCat})*\n` +
                        `│\n` +
                        `│ _“${item.text}”_\n` +
                        `│ — *${item.author}*\n` +
                        `╰─────────────────▰\n` +
                        `${BOT_SIGNATURE}`;

        await sock.sendMessage(jid, { text: mensaje }, { quoted: m });
    }
};
