// owners.js - Configuración centralizada de dueños (Owners) de DARK-BOTv2026

const owners = [
  // [ "Número o LID", "Nombre / Rol", esOwnerVerdadero ]
  ["584123261234", "Carlos (Creador Principal)", true],
  ["28510563336305", "Carlos (LID Principal)", true], // <- Agregamos este para que coincida con tu sesión actual
  ["584124135239", "Kleyner", true],
];

async function resolveJidNumber(senderJid, conn = null) {
  let target = senderJid;

  if (senderJid.endsWith('@lid') && conn) {
    try {
      if (conn.signalRepository?.lidMapping?.getPNForLID) {
        const pn = await conn.signalRepository.lidMapping.getPNForLID(senderJid);
        if (pn) target = pn;
      } else if (conn.store?.contacts?.[senderJid]) {
        const contact = conn.store.contacts[senderJid];
        target = contact.phoneNumber || contact.jid || senderJid;
      }
    } catch (_) {}
  }

  return target.replace(/[^0-9]/g, '').split(':')[0];
}

async function isOwner(senderJid, conn = null) {
  if (!senderJid) return false;

  const cleanNumber = await resolveJidNumber(senderJid, conn);
  const rawClean = senderJid.replace(/[^0-9]/g, '');

  let isListed = owners.some(
    owner =>
      cleanNumber.includes(owner[0]) ||
      owner[0].includes(cleanNumber) ||
      rawClean.includes(owner[0]) ||
      owner[0].includes(rawClean)
  );
  if (isListed) return true;

  if (conn && conn.user && conn.user.id) {
    const botNumber = conn.user.id.replace(/[^0-9]/g, '').split(':')[0];
    if (cleanNumber === botNumber || rawClean === botNumber) return true;
  }

  return false;
}

module.exports = {
  owners,
  isOwner
};
