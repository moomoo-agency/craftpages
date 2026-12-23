import type { Translation } from '../types'

const messages: Translation['sync'] = {
  title: 'Sincronizzazione tra computer',
  description:
    'Lavora a questo progetto da più computer. Ognuno riceve le modifiche degli altri, le modifiche non salvate e la cronologia delle pubblicazioni, e vede chi ha aperto quale pagina.',
  accessTitle: 'Prima di sincronizzare con un cliente o un collega',
  access:
    'Chi sincronizza un progetto può modificarlo tutto e pubblicarlo: non ci sono ruoli. Il suo computer ha anche bisogno della stessa connessione. Un token Cloudflare che può pubblicare può modificare ogni Worker di quell’account, e un accesso FTP apre tutte le cartelle che raggiunge. Condividi quindi una connessione solo se è dell’account Cloudflare del sito stesso, o di un utente FTP limitato a questo sito.',
  where: 'Tieni i dati di sincronizzazione in',
  modeCloudflare: 'Cloudflare',
  modeServer: 'Server FTP / SFTP',
  modeCloudflareHint:
    'Il tuo account Cloudflare. Modifiche e chi sta lavorando arrivano sugli altri computer in pochi secondi.',
  modeServerHint:
    'Una cartella sul tuo hosting, cifrata con una passphrase. Gli altri computer vedono le modifiche entro circa un minuto.',
  connection: 'Connessione',
  noConnections:
    'Nessuna connessione adatta: aggiungila in Impostazioni app → Connessioni di deploy.',
  tokenCheckFailed:
    'Impossibile verificare cosa può fare questo token. Controlla la connessione, o prova la connessione nelle Impostazioni app.',
  folder: 'Cartella di sincronizzazione sul server',
  folderHint:
    'Meglio fuori dalla cartella del sito (accanto a public_html, non dentro). Più progetti possono condividerla.',
  passphrase: 'Passphrase di sincronizzazione',
  passphraseChooseHint:
    'Cifra tutto nella cartella di sincronizzazione. Serve anche agli altri computer; non si può recuperare, quindi conservala bene.',
  passphraseHint: 'La passphrase scelta quando è stata attivata la sincronizzazione.',
  passphraseRepeat: 'Ripeti la passphrase',
  passphraseMismatch: 'Le due passphrase non coincidono.',
  setupCloudflare:
    'Attivando la sincronizzazione viene creato in questo account un piccolo Worker craftpages-sync e un bucket R2 (entrambi nel piano gratuito). Il token API deve avere Workers Scripts · Edit e Workers R2 Storage · Edit.',
  setupServer:
    'Attivando la sincronizzazione la cartella viene creata se serve. Solo questa app può leggerla: tutto è cifrato.',
  turnOn: 'Attiva la sincronizzazione',
  settingUp: 'Configurazione…',
  enabled: 'Sincronizzazione attiva.',
  syncNow: 'Sincronizza ora',
  turnOff: 'Disattiva la sincronizzazione',
  turnOffConfirm:
    'Smettere di sincronizzare su questo computer? Non viene cancellato nulla, né qui né nei dati di sincronizzazione.',
  turnedOff: 'Sincronizzazione disattivata su questo computer.',
  factWhere: 'Dati di sincronizzazione',
  factLast: 'Ultima sincronizzazione qui',
  factLatest: 'Ultima sincronizzazione',
  factPeople: 'Aperto ora su',
  latest: '{device}, {date}',
  newer: 'Più recente di questa cartella',
  nobody: 'Nessun altro computer',
  personOn: '{device} ({page})',
  presenceNote:
    'Anche {names} ha questo progetto aperto. Le modifiche alla stessa pagina su due computer si uniscono quando sincronizzi; se entrambi hanno cambiato lo stesso file, scegli quale tenere.',
  neverSynced: 'Non ancora sincronizzato',
  lastSync: 'Ultima sincronizzazione {date}',
  resultPulled: {
    one: '{count} modifica arrivata da {device}.',
    other: '{count} modifiche arrivate da {device}.'
  },
  resultPushed: 'Le modifiche di questa cartella sono state inviate.',
  resultConflicts: {
    one: '{count} file è stato cambiato su entrambi i computer: vedi sotto.',
    other: '{count} file sono stati cambiati su entrambi i computer: vedi sotto.'
  },
  resultNothing: 'Già allineato: niente da sincronizzare.',
  conflictsTitle: 'Cambiati su entrambi i computer',
  conflictsHelp:
    'Entrambi i computer hanno cambiato la stessa parte di questi file, quindi non si possono unire. Questa cartella ha ancora la sua versione; l’altra è tenuta da parte. Confrontale, poi tienine una. Per tenere qualcosa da entrambe, tienine una e riscrivi l’altra modifica.',
  exposed:
    'La cartella di sincronizzazione è dentro quella in cui pubblichi il sito, quindi si può scaricare dal web (è cifrata, ma non dovrebbe essere pubblica). Disattiva la sincronizzazione e riattivala con una cartella accanto a quella del sito, ad es. /craftpages-sync.',
  computerName: 'Nome di questo computer',
  computerNameHint: 'Come lo chiamano gli altri computer e la cronologia delle pubblicazioni.',
  computerNamePlaceholder: 'ad es. Portatile di Rosa',
  compare: 'Confronta',
  keepMine: 'Tieni la mia',
  keptMine:
    'Tieni il {path} di questa cartella. Andrà agli altri computer alla prossima sincronizzazione.',
  onlyMine: 'Solo nella tua versione',
  onlyMineHelp: 'Si perde se usi la loro.',
  onlyTheirs: 'Solo nella loro',
  onlyTheirsHelp: 'Si perde se tieni la tua.',
  sameText: 'Stesso testo (cambia solo codice o impaginazione).',
  deletedHere: 'Hai eliminato questo file.',
  deletedThere: 'L’hanno eliminato sull’altro computer.',
  resultMerged: {
    one: 'Le modifiche a {files} dei due computer sono state unite.',
    other: 'Le modifiche dei due computer sono state unite in {count} file ({files}).'
  },
  useTheirs: 'Usa la loro',
  tookTheirs: 'Ora usi {path} dell’altro computer. Sincronizza per condividerlo.',
  pillOk: 'Sincronizzato',
  pillBusy: 'Sincronizzazione…',
  pillBehind: 'Ricevi le modifiche da {device}',
  pillAhead: 'Sincronizza le tue modifiche',
  pillConflicts: {
    one: '{count} conflitto da controllare',
    other: '{count} conflitti da controllare'
  },
  pillError: 'Sincronizzazione non riuscita: riprova',
  alsoOpen: 'Aperto anche su {names}',
  alsoEditing:
    'Aperta anche su {names}. Salva spesso e sincronizza, così le modifiche non si scontrano.',
  openThere: 'Aperta ora su {device}',
  getButton: 'Da un altro computer…',
  getHint: 'Scarica un progetto sincronizzato su un altro computer',
  getIntro:
    'Prendi un progetto che un altro computer sincronizza: scegli dove sono i suoi dati, poi scaricalo in una cartella vuota qui.',
  find: 'Trova progetti',
  noProjects: 'Ancora nessun progetto sincronizzato lì.',
  download: 'Scarica…',
  downloading: 'Download…'
}

export default messages
