// owners.js - Configuración centralizada de dueños (Owners) de DARK-BOTv2026

const owners = [
  // [ "Número o LID", "Nombre / Rol", esOwnerVerdadero ]
  ["584123261234", "Carlos (Creador Principal)", true],
  ["28510563336305", "Carlos (LID Principal)", true],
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

async function isOwner(senderJid, conn = null) {
  if (!senderJid || typeof senderJid !== 'string') return false;
  if (senderJid.endsWith('@g.us') || senderJid.endsWith('@newsletter') || senderJid === 'status@broadcast') {
    return false;
  }

  const cleanNumber = await resolveJidNumber(senderJid, conn);
  const rawClean = extraerDigitosBase(senderJid);

  if (!cleanNumber || cleanNumber.length < 7) return false;

  const activeOwners = owners.filter(
    (owner) => Array.isArray(owner) && owner[2] === true && String(owner[0] || '').trim().length > 0
  );

  const isListed = activeOwners.some((owner) => {
    const ownerId = extraerDigitosBase(owner[0]);
    if (!ownerId) return false;
    return cleanNumber === ownerId || rawClean === ownerId;
  });

  if (isListed) return true;

  return false;
}

module.exports = {
  owners,
  isOwner
};
