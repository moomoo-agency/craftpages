import type { Translation } from '../types'

const messages: Translation['tasks'] = {
  title: 'Attività',
  noProject: 'Apri un progetto per vedere le sue attività.',
  todoTitle: 'Da fare',
  todoIntro: 'Cosa resta da fare su questo sito. Spunta un’attività quando è fatta.',
  doneTitle: 'Fatte',
  add: 'Aggiungi',
  addPlaceholder: 'Aggiungi un’attività…',
  addLabel: 'Nuova attività',
  empty: 'Niente da fare. Aggiungi un’attività qui sopra.',
  allDone: 'Tutto fatto.',
  noDone: 'Le attività completate compaiono qui.',
  markDone: 'Segna “{title}” come fatta',
  markOpen: 'Segna “{title}” come da fare',
  edit: 'Modifica',
  editLabel: 'Modifica “{title}”',
  delete: 'Elimina',
  deleteLabel: 'Elimina “{title}”',
  save: 'Salva',
  cancel: 'Annulla',
  titleLabel: 'Attività',
  noteLabel: 'Nota',
  notePlaceholder: 'Dettagli, link, chi se ne occupa…',
  fromWordPress: 'Importazione WordPress',
  doneAt: 'Fatta il {date}',
  openCount: { one: '{count} attività da fare', other: '{count} attività da fare' },
  clearDone: 'Rimuovi le attività fatte',
  importTitle: 'Importato da WordPress',
  importText: 'Da {address} il {date}.',
  importReport: 'Vedi il resoconto dell’importazione',
  reportTitle: 'Resoconto dell’importazione WordPress'
}

export default messages
