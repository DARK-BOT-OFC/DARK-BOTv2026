const fs = require('fs');
const path = require('path');

const AUDIOS_MAP = {
    'a': 'media/a.mp3',
    'hola': 'media/Hola.mp3',
    'anadieleimporta': 'media/dylan1.mp3',
    'araara': 'media/Ara.mp3',
    'mierdadebot': 'media/insultar.mp3',
    'miardadebot': 'media/insultar.mp3',
    'meardadebot': 'media/insultar.mp3',
    'banate': 'media/Banate.mp3',
    'baneado': 'media/baneado.mp3',
    'bff': 'media/bff.mp3',
    'bebitofiufiu': 'media/bff.mp3',
    'buenasnoches': 'media/boanoite.mp3',
    'boanoite': 'media/boanoite.mp3',
    'buenastardes': 'media/boatarde.mp3',
    'boatarde': 'media/boatarde.mp3',
    'buenosdias': 'media/Buenos-dias-2.mp3',
    'chicalgante': 'media/chica lgante.mp3',
    'diagnosticadocongay': 'media/DiagnosticadoConGay.mp3',
    'diagnosticadogay': 'media/DiagnosticadoConGay.mp3',
    'esputo': 'media/Es putoo.mp3',
    'esputoo': 'media/Es putoo.mp3',
    'felizcumpleanos': 'media/Feliz cumple.mp3',
    'happybirthday': 'media/Feliz cumple.mp3',
    'fiestadeladmin': 'media/admin.mp3',
    'fiestadeladministrador': 'media/fiesta.mp3',
    'fiestadeladmin3': 'media/Fiesta1.mp3',
    'atenciongrupo': 'media/Fiesta1.mp3',
    'avisoimportante': 'media/Fiesta1.mp3',
    'gemidos': 'media/gemi2.mp3',
    'gemime': 'media/gemi2.mp3',
    'gime': 'media/gemi2.mp3',
    'gemi2': 'media/gemi2.mp3',
    'audiohentai': 'media/hentai.mp3',
    'hentai': 'media/hentai.mp3',
    'sexo': 'media/maau1.mp3',
    'horadesexo': 'media/maau1.mp3',
    'laoracion': 'media/ora.mp3',
    'labiblia': 'media/ora.mp3',
    'maricatu': 'media/cancion.mp3',
    'cancion1': 'media/cancion.mp3',
    'maricaquien': 'media/cancion.mp3',
    'murioelgrupo': 'media/Murio.m4a',
    'grupomuerto': 'media/Murio.m4a',
    'feliznavidad': 'media/navidad.m4a',
    'merrychristmas': 'media/navidad.m4a',
    'nochedepaz': 'media/Noche.mp3',
    'nochedeamor': 'media/Noche.mp3',
    'nyapasu': 'media/otaku.mp3',
    'nyanpasu': 'media/otaku.mp3',
    'gambure': 'media/otaku.mp3',
    'yabure': 'media/otaku.mp3',
    'homevengo': 'media/vengo.mp3',
    'ohmevengo': 'media/vengo.mp3',
    'omevengo': 'media/vengo.mp3',
    'onichan': 'media/Onichan.mp3',
    'oonichan': 'media/Onichan.mp3',
    'pasapack': 'media/Elmo.mp3',
    'vendestunudes': 'media/Elmo.mp3',
    'pasavideohot': 'media/Elmo.mp3',
    'pasatupack': 'media/Elmo.mp3',
    'pasafotoshot': 'media/Elmo.mp3',
    'vendestupack': 'media/Elmo.mp3',
    'quienestusenpaibotsito': 'media/Tu.mp3',
    'quienestusempaibotsito': 'media/Tu.mp3',
    'rawr': 'media/rawr.mp3',
    'raawwr': 'media/rawr.mp3',
    'siu': 'media/siu.mp3',
    'siiuu': 'media/siu.mp3',
    'siuuu': 'media/siu.mp3',
    'teamo': 'media/Te-amo.mp3',
    'ootio': 'media/oh_tio.mp3',
    'tioquerico': 'media/oh_tio.mp3',
    'unpato': 'media/pato.mp3',
    'uwu': 'media/UwU.mp3',
    'vetealavrg': 'media/vete a la verga.mp3',
    'vetealaverga': 'media/vete a la verga.mp3',
    'fiestaviernes': 'media/viernes.mp3',
    'viernes': 'media/viernes.mp3',
    'vivan': 'media/vivan.mp3',
    'vivanlosnovios': 'media/vivan.mp3',
    'yamete': 'media/Yamete-kudasai.mp3',
    'yametekudasai': 'media/Yamete-kudasai.mp3',
    'epico': 'media/Epico.mp3',
    'estovaaserepico': 'media/Epico.mp3',
    'shitpost': 'media/shitpost.mp3',
    'bienvenido': 'media/bienvenido.mp3',
    'welcome': 'media/bienvenido.mp3',
    'callafandebts': 'media/callafandebts.mp3',
    'movistar': 'media/movistar.mp3',
    'pinchemovistar': 'media/movistar.mp3',
    'reglas': 'media/reglasgrupo.mp3',
    'lasreglasdelgrupo': 'media/reglasgrupo.mp3',
    'wtf': 'media/wtf.mp3',
    'nodigasmamadas': 'media/mmds.mp3',
    'mamadas': 'media/mmds.mp3',
    'marico': 'media/Efrain_gay.mp3',
    'gay': 'media/Efrain_gay.mp3',
    'gey': 'media/Efrain_gay.mp3',
    'mamalo': 'media/mmgvo.mp3',
    'merwebo': 'media/mmgvo.mp3',
    'mamaguevo': 'media/mmgvo.mp3',
    'mmgvo': 'media/mmgvo.mp3',
    'crack': 'media/crack.mp3',
    'chad': 'media/crack.mp3',
    'patria': 'media/vivachavez.mp3',
    'socialismo': 'media/vivachavez.mp3',
    'chavez': 'media/vivachavez.mp3',
    'vivaelcomandante': 'media/vivachavez.mp3',
    'hanbre': 'media/hambre.mp3',
    'hambre': 'media/hambre.mp3',
    'estanlistoschicos': 'media/estan.mp3',
    'sicapitan': 'media/estan.mp3',
    'amigo': 'media/amigorodri.mp3',
    'mierda': 'media/amigorodri.mp3',
    'carajo': 'media/amigorodri.mp3',
    'seprendio': 'media/seprendio.mp3',
    'rumba': 'media/seprendio.mp3',
    'maldito': 'media/maldito.mp3',
    'jodete': 'media/maldito.mp3',
    'quienerestu': 'media/quienere.mp3',
    'callate': 'media/callate.mp3',
    'puta': 'media/callate.mp3',
    'tumama': 'media/tumama.mp3',
    'chavizta': 'media/chavizta.mp3',
    'maduro': 'media/chavizta.mp3',
    'yoquiero': 'media/yoquiero.mp3',
    'fumado': 'media/yoquiero.mp3',
    'barnei': 'media/barnei.mp3',
    'varni': 'media/barnei.mp3',
    'barny': 'media/barnei.mp3',
    'barni': 'media/barnei.mp3'
};

const plugin = {
    name: 'audios',
    help: ['audios'],
    tags: ['diversión'],

    async listener(sock, m, chat) {
        if (!chat || chat.isBanned || !chat.audios || m.fromMe) return;

        const textMessage = m.text || m.caption || '';
        if (!textMessage) return;

        const textClean = textMessage
            .toLowerCase()
            .trim()
            .replace(/[\s\W_]+/g, '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

        if (!textClean) return;

        let relPath = null;
        for (const key of Object.keys(AUDIOS_MAP)) {
            const matched = key === 'a' ? textClean === 'a' : textClean.includes(key);
            if (matched) {
                relPath = AUDIOS_MAP[key];
                break;
            }
        }

        if (!relPath) return;

        const fullPath = path.join(__dirname, '..', relPath);
        if (!fs.existsSync(fullPath)) return;

        try {
            const stats = fs.statSync(fullPath);
            if (stats.size < 500) return;

            const ext = path.extname(fullPath).toLowerCase();
            const mimetype = ext === '.m4a' ? 'audio/mp4' : 'audio/mpeg';

            await sock.sendPresenceUpdate('recording', m.chat);
            const audioBuffer = fs.readFileSync(fullPath);

            await sock.sendMessage(
                m.chat,
                { audio: audioBuffer, mimetype, ptt: false },
                { quoted: m }
            );
        } catch (err) {
            console.error('[AUDIO PLUGIN ERROR]:', err);
        }
    }
};

module.exports = plugin;
