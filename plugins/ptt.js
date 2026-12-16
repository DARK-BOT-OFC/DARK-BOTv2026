const fs = require('fs')
const path = require('path')
const os = require('os')
const { execFile } = require('child_process')
const { promisify } = require('util')
const { downloadContentFromMessage } = require('@whiskeysockets/baileys')

const execFileAsync = promisify(execFile)

async function react(conn, m, emoji) {
  try {
    await conn.sendMessage(m.chat, {
      react: {
        text: emoji,
        key: m.key
      }
    })
  } catch (e) {
    console.error('[ERROR REACCIÓN]', e)
  }
}

async function streamToBuffer(stream) {
  const chunks = []
  for await (const chunk of stream) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

function getVideoMessage(m) {
  const quoted = m.message?.extendedTextMessage?.contextInfo?.quotedMessage
  if (quoted?.videoMessage) return quoted.videoMessage
  if (m.message?.videoMessage) return m.message.videoMessage
  return null
}

let handler = async (m, { conn, usedPrefix = '.' }) => {
  const videoMsg = getVideoMessage(m)

  if (!videoMsg) {
    await react(conn, m, '⚠️')
    return conn.sendMessage(
      m.chat,
      { text: `Responde a un video o envíalo con *${usedPrefix}ptt* para extraer la pista de audio.` },
      { quoted: m }
    )
  }

  // 1. Reacciona al tomar la orden
  await react(conn, m, '⏳')

  const tmpDir = os.tmpdir()
  const uniqueId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const inputPath = path.join(tmpDir, `ptt_in_${uniqueId}.mp4`)
  const outputPath = path.join(tmpDir, `ptt_out_${uniqueId}.mp3`)

  try {
    const stream = await downloadContentFromMessage(videoMsg, 'video')
    const videoBuffer = await streamToBuffer(stream)
    await fs.promises.writeFile(inputPath, videoBuffer)

    // Convierte a MP3 estándar para que WhatsApp lo trate como pista de audio
    await execFileAsync('ffmpeg', [
      '-y',
      '-i', inputPath,
      '-vn',
      '-c:a', 'libmp3lame',
      '-b:a', '128k',
      '-ar', '44100',
      outputPath
    ])

    const audioBuffer = await fs.promises.readFile(outputPath)

    await conn.sendMessage(
      m.chat,
      {
        audio: audioBuffer,
        mimetype: 'audio/mpeg',
        ptt: false
      },
      { quoted: m }
    )

    // 2. Reacciona al terminar la orden con éxito
    await react(conn, m, '✅')
  } catch (err) {
    console.error('[ERROR .PTT]', err)
    await react(conn, m, '❌')
    await conn.sendMessage(
      m.chat,
      { text: 'Error al extraer la pista de audio. Verifica que `ffmpeg` soporte `libmp3lame` y que el video tenga audio.' },
      { quoted: m }
    )
  } finally {
    await fs.promises.rm(inputPath, { force: true }).catch(() => {})
    await fs.promises.rm(outputPath, { force: true }).catch(() => {})
  }
}

handler.help = ['ptt']
handler.tags = ['tools']
handler.command = /^ptt$/i

module.exports = handler
