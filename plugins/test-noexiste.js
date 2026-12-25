module.exports = {
    command: ["testnoexiste", "noexiste"],
    help: ["testnoexiste"],
    tags: ["test"],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;
        const usedPrefix = ".";
        const cmdMostrado = Array.isArray(args) && args.length > 0 ? ` ${args.join(" ")}` : " ";

        const mensaje = [
            `ಠ⁠_⁠ಠ 𝐷𝐴𝑅𝐾-𝐵𝑂𝑇 𝑛𝑜 𝑟𝑒𝑐𝑜𝑛𝑜𝑐𝑒 𝑒𝑙 𝑐𝑜𝑚𝑎𝑛𝑑𝑜${cmdMostrado},`,
            `𝑝𝑎𝑟𝑎 𝑣𝑒𝑟 𝑙𝑜𝑠 𝑐𝑜𝑚𝑎𝑛𝑑𝑜𝑠 𝑢𝑠𝑎:`,
            `> ${usedPrefix}𝑚𝑒𝑛𝑢`
        ].join("\n");

        await sock.sendMessage(
            jid,
            { text: mensaje },
            { quoted: m }
        );
    }
};
