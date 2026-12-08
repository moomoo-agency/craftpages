import type { Translation } from '../types'

const messages: Translation['collections'] = {
  title: 'Raccolte',
  noProject: 'Apri un progetto per vedere le sue raccolte.',
  introTitle: 'Elenchi che compili come un modulo',
  intro:
    'Una raccolta è un insieme di voci con gli stessi campi: membri del team, prodotti, servizi, prezzi. Ogni elenco sulle pagine viene scritto dalle voci, nel design delle schede della pagina. Con le pagine delle voci attive, ogni voce ha anche una pagina tutta sua.',
  howTo:
    'Per crearne una, apri una pagina, fai clic destro su una scheda o un elemento di un elenco che si ripete (team, schede, prezzi) e scegli “Rendi questo elenco una raccolta”.',
  none: 'Ancora nessuna raccolta.',
  entriesColumn: 'Voci',
  shownOn: 'Mostrata su',
  hasPages: 'Pagine delle voci',
  entriesCount: { one: '{count} voce', other: '{count} voci' },
  draftsCount: { one: '{count} bozza', other: '{count} bozze' },
  savedFiles: {
    one: 'Salvato. È stato aggiornato {count} file del sito.',
    other: 'Salvato. Sono stati aggiornati {count} file del sito.'
  },
  savedNone: 'Salvato. Le pagine lo mostravano già.',
  keptPages:
    '{pages} ha modifiche non salvate, quindi il suo elenco non è stato aggiornato: salva quella pagina e salva di nuovo qui.',

  back: 'Raccolte',
  tabEntries: 'Voci',
  tabSettings: 'Impostazioni',
  addEntry: 'Aggiungi voce',
  noEntries:
    'Nessuna voce. Gli elenchi di questa raccolta restano vuoti finché non ne aggiungi una.',
  status: 'Stato',
  statusPublished: 'Pubblicata',
  statusDraft: 'Bozza',
  actions: 'Azioni',
  moveUp: 'Sposta “{name}” su',
  moveDown: 'Sposta “{name}” giù',
  duplicate: 'Duplica',

  newEntry: 'Nuova voce',
  editEntry: 'Modifica voce',
  noImage: 'Nessuna immagine',
  chooseImage: 'Scegli immagine…',
  altPlaceholder: 'Descrivi l’immagine (testo alternativo)',
  altLabel: 'Testo alternativo di {field}',
  richHint: 'L’HTML in linea viene mantenuto: <strong>, <em>, <a href>, <br>.',
  linkHint: 'Una pagina del sito (/contatti/) o un indirizzo completo (https://…).',
  slug: 'Nome nell’indirizzo',
  slugHint:
    'Parte dell’indirizzo della pagina della voce. Se lo cambi, il vecchio indirizzo viene reindirizzato.',
  slugAuto: 'Ricavato dal nome',
  deleteEntry: 'Elimina voce',
  deleteEntryConfirm: 'Sì, eliminala',

  deleteTitle: 'Eliminare la raccolta?',
  deleteText:
    'Gli elenchi che mostrano “{name}” mantengono le schede attuali e tornano elenchi normali. Le pagine delle voci vengono rimosse e i loro indirizzi reindirizzano all’elenco. Le voci spariscono, ma la modifica si può annullare in Pubblica → Versioni.',
  deleteButton: 'Elimina raccolta',

  sectionGeneral: 'Raccolta',
  name: 'Nome',
  nameHint: 'Per te: si vede solo nell’app.',
  nameTaken: 'Esiste già una raccolta con questo nome.',
  titleField: 'Dà il nome a ogni voce',
  titleFieldHint: 'Usato come titolo delle pagine delle voci e per crearne gli indirizzi.',
  sectionFields: 'Campi',
  fieldsHint:
    'Letti dal primo elemento dell’elenco. Rinominali per il modulo; un campo numero o data si ordina come tale.',
  fieldName: 'Campo',
  fieldType: 'Tipo',
  fieldTypeOf: 'Tipo di {field}',
  fieldSample: 'Primo elemento',
  fieldNameOf: 'Nome del campo per “{sample}”',
  fieldsCaption: 'Campi trovati nell’elenco',
  emptyValue: '(vuoto)',
  typeText: 'Testo',
  typeRichtext: 'Testo con formattazione',
  typeImage: 'Immagine',
  typeLink: 'Link',
  typeNumber: 'Numero',
  typeDate: 'Data',

  typeList: 'Elenco',
  listHint: 'Una voce per riga.',
  typeLongtext: 'Testo lungo (una storia)',
  longtextHint:
    'Paragrafi separati da una riga vuota. ## e ### iniziano un titolo, - una voce di elenco, > una citazione; dentro funzionano **grassetto**, *corsivo* e [un link](https://…).',
  addField: 'Aggiungi campo',
  addFieldName: 'Nome del nuovo campo',
  addFieldType: 'Tipo del nuovo campo',
  addFieldPlaceholder: 'Nuovo campo, es. Storia',
  addFieldHint:
    'Un campo che non è nelle schede: per esempio la storia completa di un caso di studio, mostrata solo nelle pagine delle voci. Posizionalo in Pagine delle voci, poi compilalo in ogni voce.',
  fieldAdded:
    'Aggiunto “{field}”. Compilalo in ogni voce e posizionalo nel design della pagina della voce.',

  showTitle: 'Mostra qui una collezione',
  modeLegend: 'Questo elenco',
  modeNew: 'Diventa una nuova collezione',
  modeExisting: 'Mostra una collezione che hai già',
  showIntro: {
    one: 'Questo elenco ha {count} elemento. D’ora in poi mostra “{name}” con il design delle sue schede.',
    other:
      'Questo elenco ha {count} elementi. D’ora in poi mostra “{name}” con il design delle sue schede.'
  },
  showMatchedAll: 'Ogni elemento è stato abbinato a una voce dal suo titolo.',
  showMatched: {
    one: '{count} elemento è stato abbinato a una voce dal titolo; gli altri seguono l’ordine delle voci.',
    other:
      '{count} elementi sono stati abbinati a voci dal titolo; gli altri seguono l’ordine delle voci.'
  },
  showLimit: {
    one: 'Continua a mostrare {count} voce (puoi cambiarlo in Impostazioni).',
    other: 'Continua a mostrare {count} voci (puoi cambiarlo in Impostazioni).'
  },
  partsCaption: 'Parti della scheda e i campi che mostrano',
  partSample: 'Nella prima scheda',
  partField: 'Mostra',
  partFieldOf: 'Campo mostrato al posto di “{sample}”',
  partNew: 'Un nuovo campo: {label}',
  partKeep: 'Niente: resta come nel design',
  showAfter:
    'Un nuovo campo prende i valori dagli elementi di questo elenco, quindi un testo più breve qui resta com’è. Gli id e i numeri “01, 02…” seguono ogni voce da soli.',
  showButton: 'Mostra collezione',

  valueTitle: 'Mostra un valore di una collezione',
  valueIntro:
    'Questo punto mostra un valore di una voce (un prezzo, un nome) e cambia quando cambia la voce.',
  valueNone: 'Non ci sono ancora collezioni.',
  valueCollection: 'Collezione',
  valueEntry: 'Voce',
  valueField: 'Campo',
  valueNoFields: 'Questa collezione non ha un campo adatto a questo punto.',
  valuePreview: 'Ora mostra:',
  valueButton: 'Mostra valore',

  refresh: 'Rileggi il file',
  refreshing: 'Lettura…',
  fromFile:
    'Queste voci sono lette da {path}. Modificale lì (in un foglio di calcolo o un editor di testo), poi premi “Rileggi il file”.',
  readEntries: {
    one: '{count} voce letta.',
    other: '{count} voci lette.'
  },
  readIgnored: 'Colonne che non corrispondono a nessun campo, lasciate fuori: {columns}.',
  readMissing: 'Nessuna colonna per: {fields}.',

  sectionValues: 'Valori singoli',
  valuesHint: 'Punti delle pagine che mostrano un valore di una voce.',
  removeValue: 'Non mostrare più',
  removeList: 'Non mostrare più qui',
  removeListConfirm: 'Le schede restano come sono ora, come HTML normale.',

  sectionSource: 'Da dove vengono le voci',
  sourceHint:
    'Inserisci le voci qui, oppure tienile in un file CSV o JSON nella cartella del sito (un export da foglio di calcolo, un file scritto da un altro strumento).',
  sourceApp: 'Inserite in CraftPages',
  sourceFile: 'Lette da un file nella cartella del sito',
  sourcePath: 'File',
  sourcePathHint:
    'Le colonne sono abbinate ai campi per nome. “slug” e “status” (published o draft) sono facoltativi; il testo alternativo di un’immagine va in “<campo> alt”. Il file resta fuori dal sito pubblicato.',
  sourceChoose: 'Scegli un file .csv o .json…',
  exportPath: 'Salva le voci in un file',
  exportHint: 'Le scrive come CSV o JSON, poi le legge da lì.',
  exportButton: 'Salva nel file',
  exported: 'Salvate in {path}. D’ora in poi le voci sono lette da lì.',

  sectionSchema: 'Per i motori di ricerca',
  schemaHint:
    'Descrive le voci come dati strutturati (JSON-LD schema.org): nelle pagine che le elencano e nelle pagine delle voci.',
  schemaKind: 'Le voci sono',
  schemaNone: 'Non descritte',
  schemaProp: 'Proprietà',
  schemaField: 'Campo',
  schemaAfterSave: 'Salva per vedere quale campo va dove (prima viene dedotto dai nomi).',
  kindPerson: 'Persone (Person)',
  kindService: 'Servizi (Service)',
  kindProduct: 'Prodotti (Product)',
  kindCreativeWork: 'Lavori, casi studio (CreativeWork)',
  kindArticle: 'Articoli, notizie (Article)',
  kindEvent: 'Eventi (Event)',
  kindReview: 'Testimonianze, recensioni (Review)',
  kindQuestion: 'Domande e risposte (FAQ)',

  sectionLists: 'Dove si vede',
  listsHint: 'Ogni elenco viene riscritto dalle voci pubblicate a ogni salvataggio.',
  order: 'Ordine',
  orderOwn: 'Come in Voci',
  orderAsc: '{field}, A → Z / dal più basso',
  orderDesc: '{field}, Z → A / dal più alto',
  limit: 'Mostra al massimo',
  limitHint: 'Vuoto: tutte.',
  filter: 'Solo le voci in cui',
  filterHint: 'Per una pagina che mostra un solo tipo (una categoria).',
  filterField: 'Campo da filtrare',
  filterNone: 'Nessun filtro',
  filterValue: 'è uguale a…',

  sectionPages: 'Pagine delle voci',
  pagesHint:
    'Una pagina per ogni voce pubblicata, creata da una pagina del sito usata come design (un membro del team di esempio, un prodotto di esempio).',
  pagesOn: 'Dai a ogni voce una pagina tutta sua',
  template: 'Pagina di design',
  templateHint:
    'Questa pagina diventa il design ed esce dal sito pubblicato (puoi rimetterla in Pagine).',
  templateChoose: 'Scegli una pagina…',
  pattern: 'Indirizzo',
  patternHint: '{slug} viene sostituito dal nome nell’indirizzo di ogni voce, ad es. /team/{slug}/',
  cardLink: 'I link delle schede aprono la pagina della voce',
  cardLinkHint: 'Questo link nelle schede dell’elenco porta alla pagina della voce.',
  cardLinkNone: 'No, mantieni il link di ogni voce',
  placed: {
    one: '{count} campo su {total} posizionato',
    other: '{count} campi su {total} posizionati'
  },
  pointButton: 'Indica dove vanno i campi…',
  pointFirst:
    'Indica dove vanno i campi nella pagina di design, altrimenti tutte le pagine delle voci saranno uguali a lei.',
  saveSettings: 'Salva impostazioni',

  pointTitle: 'Design della pagina della voce',
  pointPrompt: 'Fai clic dove va “{field}”',
  pointHelpLongtext:
    'Fai clic sulla colonna in cui va la storia (Più ampio la raggiunge da un paragrafo). Tutto ciò che contiene viene sostituito dalla storia di ogni voce.',
  pointHelpText:
    'Fai clic sul titolo o sul paragrafo che lo mostra. Il suo testo viene sostituito da quello di ogni voce.',
  pointHelpImage:
    'Fai clic sull’immagine (o su ciò che la contiene). Viene sostituita da quella di ogni voce.',
  pointHelpLink:
    'Fai clic sul link o sul pulsante. Il suo indirizzo viene sostituito da quello di ogni voce.',
  pointNoImage: 'Lì non c’è un’immagine. Fai clic su un’immagine o su ciò che la contiene.',
  pointSkipHint: 'Salta un campo per lasciarlo fuori dalle pagine delle voci.',
  pointSave: 'Salva posizioni',

  makeTitle: 'Rendi questo elenco una raccolta',
  reading: 'Lettura dell’elenco…',
  makeIntro:
    '{count} elementi diventano voci. Da ora le modifichi in Raccolte, e l’elenco di questa pagina viene scritto da loro nel design delle sue schede.',
  makeAfter:
    'Le parti uguali in ogni elemento (un’etichetta “Leggi di più”) restano parte della scheda.',
  makeButton: 'Crea raccolta',
  making: 'Creazione…',
  trLanguage: 'Lingua',
  trSummary: '{done} di {count} voci tradotte del tutto in {language}.',
  trFallback: 'Finché una voce non è tradotta, le pagine in {language} la mostrano in {base}.',
  trPages: 'Una voce ha la sua pagina in {language} appena qualcosa è tradotto.',
  trFromFile:
    'Le voci sono lette da {path}, anche le traduzioni: aggiungi lì colonne come “{column}”, poi rileggi il file.',
  trMissing: 'Da tradurre',
  trPartial: 'Tradotta in parte',
  trOutdated: 'Originale cambiato',
  trDone: 'Tradotta',
  trTranslate: 'Traduci',
  trEdit: 'Modifica',
  trTitle: '{name} in {language}',
  trFormHint:
    'Lascia un campo vuoto per mostrare l’originale. Nomi, prezzi e link uguali in ogni lingua non sono qui (Impostazioni → Campi).',
  trOriginal: 'Originale',
  trChangedWas: 'L’originale è cambiato dopo la traduzione. Era: “{was}”',
  trIn: '{field} in {language}',
  trSameImage: 'La stessa immagine',
  trOtherImage: 'Un’altra immagine per {language}…',
  trUseSame: 'Usa la stessa immagine',
  trSlug: 'Indirizzo della pagina in {language}',
  trSlugHint: 'Vuoto: lo stesso dell’originale.',
  trUpToDate: 'Segna come aggiornata',
  trUpToDateHint: 'La traduzione va bene così, anche se l’originale è cambiato.',
  trCardTitle: 'Testo delle schede',
  trCardHint:
    'Parole che fanno parte del design della scheda e non di una voce, come “Leggi di più” o un’etichetta. Ogni elenco nella pagina in {language} le mostra come le scrivi qui.',
  trCardSave: 'Salva il testo delle schede',
  trDesignTitle: 'Pagine delle voci',
  trDesignOwn: 'Le pagine delle voci in {language} sono fatte da {path}.',
  trDesignShared:
    'Le pagine delle voci in {language} sono fatte da {path} con intestazione, piè di pagina e menu in {language}. Il suo testo proprio (un link “Torna a tutti i lavori”) resta in {base}.',
  trAddress: 'Indirizzo: {pattern}',
  trDesignEdit: 'Modifica il design',
  trDesignRewrite: 'Aggiorna le pagine delle voci',
  trDesignCopy: 'Crea una copia in {language} da tradurre…',
  trColumn: 'Tradotto',
  trColumnOf: '{field} è tradotto',
  trColumnHint:
    'I campi tradotti hanno un valore per lingua. Gli altri (il nome di una persona, un prezzo, una data) sono uguali in ogni lingua. I link portano alla stessa pagina in ogni lingua, se esiste.',
  trPattern: 'Indirizzo in {language}',
  trPatternHint: 'Vuoto: lo stesso indirizzo dentro la cartella della lingua.'
}

export default messages
