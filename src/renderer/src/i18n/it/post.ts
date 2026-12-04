import type { Translation } from '../types'

const messages: Translation['post'] = {
  back: 'Tutti gli articoli',
  stateUnsaved: 'Modifiche non salvate',
  stateNew: 'Non ancora salvato',
  stateSaved: 'Salvato il {date}',
  backToEditor: 'Torna all’editor',
  unschedule: 'Annulla programmazione',
  unpublish: 'Annulla pubblicazione',
  update: 'Aggiorna',
  saveDraft: 'Salva bozza',
  schedule: 'Programma',
  publish: 'Pubblica',
  goesLive: 'Va online il {date}',

  leaveMessage: 'Hai modifiche non salvate.',
  keepEditing: 'Continua a modificare',
  discardChanges: 'Scarta modifiche',
  saveAndLeave: 'Salva ed esci',
  confirmDelete: 'Eliminare “{title}”? Il file dell’articolo resta in .sitecms/trash.',
  confirmDeletePublished:
    'Eliminare “{title}”? La sua pagina viene rimossa dal sito e il suo URL reindirizza all’elenco degli articoli. Il file dell’articolo resta in .sitecms/trash.',
  untitled: 'Senza titolo',
  deletePost: 'Elimina articolo',
  deletePostConfirm: 'Elimina articolo…',

  scheduledFor:
    'Programmato per il {date} su {path}. CraftPages lo pubblica a quell’ora mentre l’app è in esecuzione, anche a finestra chiusa. Se il computer è spento o in stop, esce appena si riaccende.',
  publishedAt: 'Pubblicato su {path}',
  unpublished:
    'Pubblicazione annullata: la pagina è stata rimossa dal sito e il suo URL ora reindirizza all’elenco degli articoli.',
  updated: 'Aggiornato sul sito.',
  draftSaved: 'Bozza salvata.',
  filesWritten: { one: '{count} file scritto.', other: '{count} file scritti.' },
  filesRemoved: { one: '{count} file rimosso.', other: '{count} file rimossi.' },
  deployHint: 'Per metterlo online, usa “{action}”.',

  previewTitle: 'Anteprima dell’articolo',
  titleLabel: 'Titolo dell’articolo',
  titlePlaceholder: 'Aggiungi un titolo',
  bodyPlaceholder: 'Inizia a scrivere o digita / per scegliere un blocco',

  tabsLabel: 'Impostazioni articolo',
  tabPost: 'Articolo',
  tabBlock: 'Blocco',
  languageLabel: 'Lingua',
  languageHint:
    'Il suo indirizzo è nella cartella della lingua. I pulsanti aprono le versioni in altre lingue, o ne creano una (+).',
  languageHintNew:
    'Il suo indirizzo è nella cartella della lingua. Salvalo una volta per tradurlo in altre lingue.',
  versions: 'Versioni in altre lingue',
  translateTip: 'Traduci in {language}: una bozza copiata dall’articolo salvato, collegata a esso',
  slugLabel: 'URL',
  slugHintPublished: 'Se lo cambi, la pagina si sposta e il vecchio URL reindirizza al nuovo.',
  slugHintManual: 'Lettere minuscole, cifre e trattini.',
  slugHintAuto: 'Segue il titolo finché non lo modifichi.',
  dateLabel: 'Data di pubblicazione',
  dateHintFuture:
    'Data futura: “Pubblica” diventa “Programma” e l’articolo va online in quel momento.',
  tagsLabel: 'Tag',
  tagsPlaceholder: 'Aggiungi un tag e premi Invio',
  removeTag: 'Rimuovi il tag {tag}',
  tagsHint: 'Ogni tag ha una pagina che elenca i suoi articoli.',
  tagsHintExample: 'Ogni tag ha una pagina che elenca i suoi articoli, ad es. {path}.',
  coverLabel: 'Immagine di copertina',
  noCover: 'Nessuna copertina',
  chooseCover: 'Scegli immagine…',
  changeCover: 'Cambia immagine…',
  coverHint: 'Appare nella scheda dell’articolo e come immagine per i social.',
  altLabel: 'Testo alternativo',
  altPlaceholder: 'Descrivi l’immagine',
  altHint: 'Viene letto a chi non può vedere l’immagine.',
  excerptLabel: 'Estratto',
  excerptHint: {
    one: '{count} carattere (ideale 70–160). Appare nella scheda e nel feed, e come meta description se non ne imposti una qui sotto. Se è vuoto, si usano le prime parole dell’articolo.',
    other:
      '{count} caratteri (ideale 70–160). Appare nella scheda e nel feed, e come meta description se non ne imposti una qui sotto. Se è vuoto, si usano le prime parole dell’articolo.'
  },
  shareCropLabel: 'Trascina l’immagine per scegliere cosa mostra la scheda',
  shareCropReset: 'Centra',
  socialLabel: 'Immagine social',
  noSocial: 'Nessuna immagine: le condivisioni non ne mostrano',
  chooseSocial: 'Usa un’altra immagine…',
  useCover: 'Usa la copertina',
  socialHint:
    'Mostrata quando l’articolo viene condiviso sui social e nelle chat. Ritagliata a 1200×630 se non ha già quella forma.',
  socialFromCover:
    'Le condivisioni mostrano la copertina. Scegli un’altra immagine per mostrare altro; viene ritagliata a 1200×630 se non ha già quella forma.',
  socialFromDefault:
    'Le condivisioni mostrano l’immagine predefinita del sito (impostata in SEO). Scegline una per questo articolo; viene ritagliata a 1200×630 se non ha già quella forma.',
  seoHeading: 'Ricerca e social',
  noDescription: 'Nessuna descrizione.',
  seoTitleLabel: 'Titolo SEO',
  seoTitleHint: {
    one: '{count} carattere. Se è vuoto, si usa il titolo dell’articolo.',
    other: '{count} caratteri. Se è vuoto, si usa il titolo dell’articolo.'
  },
  seoDescriptionLabel: 'Meta description',
  seoDescriptionHint: {
    one: '{count} carattere (ideale 70–160). Appare nei risultati di ricerca e quando l’articolo viene condiviso. Se è vuoto, si usa l’estratto.',
    other:
      '{count} caratteri (ideale 70–160). Appare nei risultati di ricerca e quando l’articolo viene condiviso. Se è vuoto, si usa l’estratto.'
  },

  statusDraft: 'Bozza',
  statusScheduled: 'Programmato',
  statusPublished: 'Pubblicato',

  breakTitle: 'Posizione del banner',
  breakDescription: 'Il punto in cui l’articolo si divide attorno al banner del layout.',
  breakNote: 'Qui c’è il banner del layout; l’articolo continua sotto.',
  columnsTitle: 'Colonne di testo',
  columnsDescription: 'Paragrafi distribuiti su 2 o 3 colonne, come in un giornale.',
  columnsPlaceholder: 'Testo che scorre tra le colonne…',
  columnsPanel: 'Colonne',
  columnsCount: 'Numero di colonne',
  columnsOption: { one: '{count} colonna', other: '{count} colonne' },
  columnsHelp: 'Sui telefoni il testo diventa una sola colonna.',
  codeTitle: 'Codice',
  codeDescription: 'Codice con evidenziazione della sintassi, numeri di riga e pulsante Copia.',
  codePlaceholder: 'Scrivi o incolla il codice…',
  codePanel: 'Codice',
  codeLanguage: 'Linguaggio',
  codePlainText: 'Testo semplice',
  codeTheme: 'Tema colori',
  codeThemeDark: 'Scuri',
  codeThemeLight: 'Chiari',
  codeFileName: 'Nome del file',
  codeFileNameHelp: 'Mostrato sopra il codice, es. app.js. Lascia vuoto per nessuno.',
  codeLineNumbers: 'Numeri di riga',
  codeHighlight: 'Evidenzia righe',
  codeHighlightHelp: 'Numeri delle righe da evidenziare, es. 2, 4-6.',
  codeCopy: 'Pulsante Copia',
  codeCopyHelp: 'I lettori possono copiare il codice con un clic.',
  gistTitle: 'Gist',
  gistDescription:
    'Un file da un Gist di GitHub, mostrato come codice evidenziato. La pagina non carica GitHub.',
  gistInstructions:
    'Incolla il link a un gist. Per restare su una versione, usa il link di una revisione.',
  gistUrl: 'Link del gist',
  gistEmbed: 'Incorpora',
  gistPanel: 'Gist',
  gistFile: 'File',
  gistUpdate: 'Aggiorna da GitHub',
  gistLatestHelp:
    'L’articolo conserva la copia scaricata qui. Aggiorna per avere l’ultima versione del gist.',
  gistPinnedHelp: 'Il link indica una revisione, quindi l’aggiornamento resta su quella versione.',
  gistEmpty: 'Questo gist non ha file.',
  videoTitle: 'Video',
  videoDescription:
    'Un video di YouTube o Vimeo. La pagina non carica nulla da quei siti finché il lettore non preme play.',
  videoInstructions:
    'Incolla un link di YouTube o Vimeo. L’anteprima viene salvata nel tuo sito e il video si riproduce da youtube-nocookie.com.',
  videoUrl: 'Link del video',
  videoEmbed: 'Incorpora',
  videoReplace: 'Sostituisci il video',
  videoPanel: 'Video',
  videoPosterTitle: 'Titolo sull’anteprima',
  videoPosterTitleHelp:
    'È anche il nome del player per i lettori di schermo. Lascia vuoto per non mostrarlo.',
  videoRatio: 'Formato',
  videoStart: 'Inizia da',
  videoStartHelp: 'Secondi o minuti:secondi, es. 1:30.',
  videoStartInvalid: 'Scrivi l’inizio in secondi o minuti:secondi, es. 1:30.',
  videoRefresh: 'Riprendi l’anteprima da {site}',
  videoPrivacyHelp:
    'A chi non ha consentito i contenuti incorporati viene chiesto prima di riprodurre il video.',
  videoCaption: 'Aggiungi una didascalia',
  formTitle: 'Modulo',
  formDescription: 'Un modulo dal tuo account CraftForms: contatto, prenotazione o ordine.',
  formInstructions:
    'Scegli uno dei tuoi moduli CraftForms. Si carica solo sul sito di questo progetto.',
  formPanel: 'Modulo',
  formLabel: 'Modulo CraftForms',
  formChoose: 'Scegli un modulo…',
  formNoAccount: 'Prima scegli un account CraftForms per questo progetto in Moduli.',
  formNoWebsite: 'Prima scegli il sito per i moduli in Moduli.',
  categoryLabel: 'Categoria',
  categoryHint:
    'Una per articolo, mostrata dove il layout ha un badge di categoria. Ognuna ha una pagina con i suoi articoli.',
  categoryHintExample: 'La sua pagina: {path}',
  authorLabel: 'Autore',
  authorHint: 'Lascia vuoto per mantenere il nome già presente nel layout.'
}

export default messages
