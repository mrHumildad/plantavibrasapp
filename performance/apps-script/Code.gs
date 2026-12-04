/**
 * Plantavibras performance: email signups → an ordinary Google Group
 * (…@googlegroups.com).
 *
 * Google has no API for adding people to an ordinary group, so this does the
 * next best thing, with no manual work at the event:
 *
 *   1. Keeps every signup in a Google Sheet (once per address).
 *   2. Emails the person, in their language, a one-tap "Join" link. Tapping it
 *      sends an empty message to GROUP+subscribe@googlegroups.com from their own
 *      address, and Google then asks them to confirm. That way people confirm
 *      their own address and nobody is added without saying yes.
 *   3. For anyone who did not tap it: run listPending() and paste the result
 *      into the group's People → Invite members (up to 100 at a time; works
 *      for addresses without a Google account too), then markInvited().
 *
 * Deploy (once):
 *   1. Make the group: groups.google.com → Create group. In "Who can join",
 *      choose "Anyone on the web can ask" or "Anyone can join".
 *   2. Create a Google Sheet; Extensions → Apps Script; paste this file.
 *   3. Fill GROUP_NAME and KEY below (KEY = any random word, the same as
 *      VITE_SIGNUP_KEY in performance/.env.local).
 *   4. Deploy → New deployment → Web app. Execute as: Me. Who has access: Anyone.
 *      Accept the permissions (send email as you, edit this sheet).
 *   5. Put the /exec URL in performance/.env.local as VITE_SIGNUP_URL, rebuild.
 *
 * Gmail accounts can send to about 100 recipients a day from Apps Script. Past
 * that, signups are still kept (status "quota") for the Invite members paste.
 */

/** The part before @googlegroups.com. */
const GROUP_NAME = 'your-group-name'
/** Shared with VITE_SIGNUP_KEY: stops casual misuse of the endpoint. */
const KEY = 'change-me'

const GROUP_EMAIL = GROUP_NAME + '@googlegroups.com'
const JOIN_MAIL = 'mailto:' + GROUP_NAME + '+subscribe@googlegroups.com?subject=join'
const JOIN_WEB = 'https://groups.google.com/g/' + GROUP_NAME

const WORDS = {
  ca: {
    subject: 'Plantavibras: un clic per unir-te',
    hello: 'Gràcies per vibrar amb nosaltres.',
    body: "Per rebre les properes sessions de Plantavibras, toca el botó: s'obrirà un correu buit cap al grup; envia'l i Google et demanarà que ho confirmis.",
    button: "Uneix-me al grup",
    web: 'O entra des del web:',
    ignore: "Si no has estat tu, ignora aquest correu: no t'afegirem a res.",
  },
  es: {
    subject: 'Plantavibras: un clic para unirte',
    hello: 'Gracias por vibrar con nosotros.',
    body: 'Para recibir las próximas sesiones de Plantavibras, toca el botón: se abrirá un correo vacío hacia el grupo; envíalo y Google te pedirá que lo confirmes.',
    button: 'Unirme al grupo',
    web: 'O entra desde la web:',
    ignore: 'Si no has sido tú, ignora este correo: no te añadiremos a nada.',
  },
  it: {
    subject: 'Plantavibras: un clic per iscriverti',
    hello: 'Grazie per aver vibrato con noi.',
    body: "Per ricevere le prossime sessioni di Plantavibras, tocca il pulsante: si aprirà un'email vuota verso il gruppo; inviala e Google ti chiederà di confermare.",
    button: 'Iscrivimi al gruppo',
    web: 'Oppure dal web:',
    ignore: 'Se non sei stato tu, ignora questa email: non ti iscriveremo a nulla.',
  },
  en: {
    subject: 'Plantavibras: one tap to join',
    hello: 'Thank you for vibrating with us.',
    body: 'To hear about the next Plantavibras sessions, tap the button: it opens an empty email to the group; send it and Google will ask you to confirm.',
    button: 'Join the group',
    web: 'Or join on the web:',
    ignore: 'If this was not you, ignore this email: we will not add you to anything.',
  },
}

function doPost(e) {
  let email = ''
  let lang = 'ca'
  try {
    const body = JSON.parse(e.postData.contents)
    if (body.key !== KEY) return reply({ ok: false, error: 'bad-key' })
    email = String(body.email || '').trim().toLowerCase()
    lang = WORDS[body.lang] ? body.lang : 'ca'
  } catch (err) {
    return reply({ ok: false, error: 'bad-body' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    return reply({ ok: false, error: 'bad-email' })
  }

  const lock = LockService.getScriptLock()
  lock.waitLock(10000)
  try {
    const sheet = signupSheet()
    // Once per address: a second test by the same person sends nothing new.
    const known = sheet.getRange(2, 2, Math.max(1, sheet.getLastRow() - 1), 1).getValues().flat()
    if (known.indexOf(email) >= 0) return reply({ ok: true, status: 'known' })

    let status = 'emailed'
    if (MailApp.getRemainingDailyQuota() < 1) {
      status = 'quota'
    } else {
      try {
        sendJoinEmail(email, WORDS[lang])
      } catch (err) {
        status = 'failed: ' + String(err).slice(0, 150)
      }
    }
    sheet.appendRow([new Date(), email, lang, status])
    return reply({ ok: true, status: status })
  } finally {
    lock.releaseLock()
  }
}

function sendJoinEmail(email, w) {
  const html =
    '<div style="font-family:monospace;background:#032201;color:#F0F4ED;padding:24px;border-radius:16px">' +
    '<p style="font-size:18px;color:#B8FE1E;font-weight:bold">PLANTAVIBRAS</p>' +
    '<p>' + w.hello + '</p>' +
    '<p>' + w.body + '</p>' +
    '<p><a href="' + JOIN_MAIL + '" style="display:inline-block;background:#B8FE1E;color:#032201;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">' + w.button + '</a></p>' +
    '<p style="font-size:13px">' + w.web + ' <a style="color:#B8FE1E" href="' + JOIN_WEB + '">' + JOIN_WEB + '</a></p>' +
    '<p style="font-size:12px;color:#9BA898">' + w.ignore + '</p>' +
    '</div>'
  const text = w.hello + '\n\n' + w.body + '\n\n' + GROUP_NAME + '+subscribe@googlegroups.com\n' + w.web + ' ' + JOIN_WEB + '\n\n' + w.ignore
  MailApp.sendEmail({ to: email, subject: w.subject, body: text, htmlBody: html, name: 'Plantavibras', replyTo: GROUP_EMAIL })
}

/** The first sheet, with a header row. */
function signupSheet() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0]
  if (sheet.getLastRow() === 0) sheet.appendRow(['when', 'email', 'lang', 'status'])
  return sheet
}

/**
 * Run from the editor: logs the addresses not yet invited, comma-separated,
 * ready to paste into the group's People → Invite members.
 */
function listPending() {
  const rows = signupSheet().getDataRange().getValues().slice(1)
  const pending = rows.filter((r) => r[3] !== 'invited').map((r) => r[1])
  Logger.log(pending.length + ' pending:\n' + pending.join(', '))
}

/** Run after pasting them: marks every row as invited. */
function markInvited() {
  const sheet = signupSheet()
  const last = sheet.getLastRow()
  if (last > 1) sheet.getRange(2, 4, last - 1, 1).setValue('invited')
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON)
}
