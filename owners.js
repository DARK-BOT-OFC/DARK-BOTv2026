// owners.js - Configuración centralizada de dueños (Owners) de DARK-BOTv2026

const owners = [
  // [ "Número de teléfono", "Nombre / Rol", esOwnerVerdadero ]
  ["584123261234", "Carlos", true],
  ["584124135239", "Kleyner", true],
];

function extraerDigitosBase(jid = '') {
  const partePrincipal = String(jid).split('@')[0].split(':')[0];
  return partePrincipal.replace(/\D/g, '');
}

async function resolveJidNumber(senderJid, conn = null) {
  let target = String(senderJid || '');

  if (target.endsWith('@lid') && conn) {
    try {
      if (conn.signalRepository?.lidMapping?.getPNForLID) {
        const pn = await conn.signalRepository.lidMapping.getPNForLID(target);
        if (pn) target = pn;
      } else if (conn.store?.contacts?.[target]) {
        const contact = conn.store.contacts[target];
        target = contact.phoneNumber || contact.jid || target;
      }
    } catch (_) {}
  }

  return extraerDigitosBase(target);
}

async function esSesionVinculada(cleanNumber, rawClean, conn = null) {
  if (!conn || !conn.user) return false;

  const candidatos = new Set();

  if (conn.user.id) {
    candidatos.add(extraerDigitosBase(conn.user.id));
    const resueltoId = await resolveJidNumber(conn.user.id, conn);
    if (resueltoId) candidatos.add(resueltoId);
  }

  if (conn.user.lid) {
    candidatos.add(extraerDigitosBase(conn.user.lid));
    const resueltoLid = await resolveJidNumber(conn.user.lid, conn);
    if (resueltoLid) candidatos.add(resueltoLid);
  }

  for (const idBot of candidatos) {
    if (!idBot || idBot.length < 6) continue;
    if (cleanNumber === idBot || rawClean === idBot) {
      return true;
    }
  }

  return false;
}

async function isOwner(senderJid, conn = null) {
  if (!senderJid || typeof senderJid !== 'string') return false;
  if (senderJid.endsWith('@g.us') || senderJid.endsWith('@newsletter') || senderJid === 'status@broadcast') {
    return false;
  }

  const cleanNumber = await resolveJidNumber(senderJid, conn);
  const rawClean = extraerDigitosBase(senderJid);

  if (!cleanNumber || cleanNumber.length < 6) return false;

  const activeOwners = owners.filter(
    (owner) => Array.isArray(owner) && owner[2] === true && String(owner[0] || '').trim().length > 0
  );

  const isListed = activeOwners.some((owner) => {
    const ownerId = extraerDigitosBase(owner[0]);
    if (!ownerId) return false;
    return cleanNumber === ownerId || rawClean === ownerId;
  });

  if (isListed) return true;

  if (await esSesionVinculada(cleanNumber, rawClean, conn)) {
    return true;
  }

  return false;
}

async function getOwnerInfo(senderJid, conn = null, fallbackPushName = '') {
  const cleanNumber = await resolveJidNumber(senderJid, conn);
  const rawClean = extraerDigitosBase(senderJid);

  // 1. Si es la cuenta vinculada, siempre se llama DARK-BOT
  if (await esSesionVinculada(cleanNumber, rawClean, conn)) {
    const numeroVinculado = extraerDigitosBase(conn?.user?.id || cleanNumber);
    return { nombre: 'DARK-BOT', numero: numeroVinculado };
  }

  // 2. Si está en la lista fija de owners
  const encontrado = owners.find((owner) => {
    if (!Array.isArray(owner) || owner[2] !== true) return false;
    const ownerId = extraerDigitosBase(owner[0]);
    return ownerId && (cleanNumber === ownerId || rawClean === ownerId);
  });

  if (encontrado) {
    return {
      nombre: encontrado[1] || fallbackPushName || cleanNumber,
      numero: extraerDigitosBase(encontrado[0])
    };
  }

  // 3. Fallback general
  return {
    nombre: 'DARK-BOT',
    numero: extraerDigitosBase(conn?.user?.id || owners[0]?.[0] || '')
  };
}

module.exports = {
  owners,
  isOwner,
  getOwnerInfo
};
