import type { Translation } from '../types'

const messages: Translation['tasks'] = {
  title: 'Завдання',
  noProject: 'Відкрийте проєкт, щоб побачити його завдання.',
  todoTitle: 'Зробити',
  todoIntro: 'Що лишилося зробити на цьому сайті. Позначте завдання, коли воно виконане.',
  doneTitle: 'Виконано',
  add: 'Додати',
  addPlaceholder: 'Додати завдання…',
  addLabel: 'Нове завдання',
  empty: 'Немає завдань. Додайте завдання вище.',
  allDone: 'Усе виконано.',
  noDone: 'Тут з’являться виконані завдання.',
  markDone: 'Позначити «{title}» виконаним',
  markOpen: 'Позначити «{title}» невиконаним',
  edit: 'Змінити',
  editLabel: 'Змінити «{title}»',
  delete: 'Видалити',
  deleteLabel: 'Видалити «{title}»',
  save: 'Зберегти',
  cancel: 'Скасувати',
  titleLabel: 'Завдання',
  noteLabel: 'Нотатка',
  notePlaceholder: 'Подробиці, посилання, хто виконує…',
  fromWordPress: 'Імпорт з WordPress',
  doneAt: 'Виконано {date}',
  openCount: { one: '{count} завдання', few: '{count} завдання', many: '{count} завдань', other: '{count} завдання' },
  clearDone: 'Прибрати виконані',
  importTitle: 'Імпортовано з WordPress',
  importText: 'З {address}, {date}.',
  importReport: 'Звіт про імпорт',
  reportTitle: 'Звіт про імпорт з WordPress'
}

export default messages
