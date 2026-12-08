import type { Msg } from '../types'

/** Collections: entries with fields, shown in lists on pages and on their own pages. */
export default {
  title: 'Collections',
  noProject: 'Open a project to see its collections.',
  introTitle: 'Lists you fill in like a form',
  intro:
    'A collection is a set of entries with the same fields: team members, products, services, prices. Each list of them on your pages is written from the entries, in the page’s own card design. With entry pages on, every entry also gets a page of its own.',
  howTo:
    'To make one, open a page, right-click a card or item in a repeating list (team, cards, prices) and choose “Make this list a collection”.',
  none: 'No collections yet.',
  entriesColumn: 'Entries',
  shownOn: 'Shown on',
  hasPages: 'Entry pages',
  entriesCount: { one: '{count} entry', other: '{count} entries' } satisfies Msg,
  draftsCount: { one: '{count} draft', other: '{count} drafts' } satisfies Msg,
  savedFiles: {
    one: 'Saved. {count} file of the site was updated.',
    other: 'Saved. {count} files of the site were updated.'
  } satisfies Msg,
  savedNone: 'Saved. The pages already showed this.',
  keptPages:
    '{pages} has unsaved edits, so its list wasn’t updated: save that page and save here again.',

  back: 'Collections',
  tabEntries: 'Entries',
  tabSettings: 'Settings',
  addEntry: 'Add entry',
  noEntries: 'No entries. Lists of this collection show nothing until you add one.',
  status: 'Status',
  statusPublished: 'Published',
  statusDraft: 'Draft',
  actions: 'Actions',
  moveUp: 'Move “{name}” up',
  moveDown: 'Move “{name}” down',
  duplicate: 'Duplicate',

  newEntry: 'New entry',
  editEntry: 'Edit entry',
  noImage: 'No image',
  chooseImage: 'Choose image…',
  altPlaceholder: 'Describe the image (alt text)',
  altLabel: 'Alt text of {field}',
  richHint: 'Inline HTML is kept: <strong>, <em>, <a href>, <br>.',
  linkHint: 'A page of the site (/contact/) or a full address (https://…).',
  slug: 'Address name',
  slugHint: 'Part of the entry page’s address. Changing it redirects the old address.',
  slugAuto: 'Made from the name',
  deleteEntry: 'Delete entry',
  deleteEntryConfirm: 'Yes, delete it',

  deleteTitle: 'Delete collection?',
  deleteText:
    'The lists showing “{name}” keep the cards they show now and become plain lists again. Entry pages are removed and their addresses redirect to the list. The entries are gone, but the change can be undone in Publish → Versions.',
  deleteButton: 'Delete collection',

  sectionGeneral: 'Collection',
  name: 'Name',
  nameHint: 'For you: shown in the app only.',
  nameTaken: 'There is a collection with this name already.',
  titleField: 'Names each entry',
  titleFieldHint: 'Used as the title of entry pages and to make their addresses.',
  sectionFields: 'Fields',
  fieldsHint:
    'Read from the list’s first item. Rename them for the form; a number or date field sorts as one.',
  fieldName: 'Field',
  fieldType: 'Type',
  fieldTypeOf: 'Type of {field}',
  fieldSample: 'First item',
  fieldNameOf: 'Field name for “{sample}”',
  fieldsCaption: 'Fields found in the list',
  emptyValue: '(empty)',
  typeText: 'Text',
  typeRichtext: 'Text with formatting',
  typeImage: 'Image',
  typeLink: 'Link',
  typeNumber: 'Number',
  typeDate: 'Date',

  typeList: 'List',
  listHint: 'One item per line.',
  typeLongtext: 'Long text (a story)',
  longtextHint:
    'Paragraphs split by a blank line. ## and ### start a heading, - a list item, > a quote; **bold**, *italic* and [a link](https://…) work inside.',
  addField: 'Add field',
  addFieldName: 'New field name',
  addFieldType: 'New field type',
  addFieldPlaceholder: 'New field, e.g. Story',
  addFieldHint:
    'A field that isn’t in the cards: for example a case study’s whole story, shown only on entry pages. Place it under Entry pages, then fill it in each entry.',
  fieldAdded: 'Added “{field}”. Fill it in each entry, and place it on the entry page design.',

  showTitle: 'Show a collection here',
  modeLegend: 'This list',
  modeNew: 'Becomes a new collection',
  modeExisting: 'Shows a collection you have',
  showIntro: {
    one: 'This list has {count} item. From now on it shows “{name}” in its own card design.',
    other: 'This list has {count} items. From now on it shows “{name}” in its own card design.'
  } satisfies Msg,
  showMatchedAll: 'Every item was matched to an entry by its title.',
  showMatched: {
    one: '{count} item was matched to an entry by its title; the rest follow the entries’ order.',
    other:
      '{count} items were matched to entries by their titles; the rest follow the entries’ order.'
  } satisfies Msg,
  showLimit: {
    one: 'It keeps showing {count} entry (you can change that in Settings).',
    other: 'It keeps showing {count} entries (you can change that in Settings).'
  } satisfies Msg,
  partsCaption: 'Parts of the card and the fields they show',
  partSample: 'In the first card',
  partField: 'Shows',
  partFieldOf: 'Field shown in place of “{sample}”',
  partNew: 'A new field: {label}',
  partKeep: 'Nothing: stays as designed',
  showAfter:
    'A new field takes its values from this list’s items, so a shorter text here stays as it is. Ids and “01, 02…” numbers follow each entry by themselves.',
  showButton: 'Show collection',

  valueTitle: 'Show a value from a collection',
  valueIntro:
    'This spot shows one value of one entry (a price, a name) and changes when the entry does.',
  valueNone: 'There are no collections yet.',
  valueCollection: 'Collection',
  valueEntry: 'Entry',
  valueField: 'Field',
  valueNoFields: 'This collection has no field that fits here.',
  valuePreview: 'Shows now:',
  valueButton: 'Show value',

  refresh: 'Read the file again',
  refreshing: 'Reading…',
  fromFile:
    'These entries are read from {path}. Change them there (in a spreadsheet or a text editor), then press “Read the file again”.',
  readEntries: {
    one: '{count} entry read.',
    other: '{count} entries read.'
  } satisfies Msg,
  readIgnored: 'Columns that match no field were left out: {columns}.',
  readMissing: 'No column for: {fields}.',

  sectionValues: 'Single values',
  valuesHint: 'Spots on pages that show one value of one entry.',
  removeValue: 'Stop showing',
  removeList: 'Stop showing here',
  removeListConfirm: 'The cards stay as they are now, as plain HTML.',

  sectionSource: 'Where entries come from',
  sourceHint:
    'Enter entries here, or keep them in a CSV or JSON file in the site folder (a spreadsheet export, a file another tool writes).',
  sourceApp: 'Entered in CraftPages',
  sourceFile: 'Read from a file in the site folder',
  sourcePath: 'File',
  sourcePathHint:
    'Columns are matched to fields by name. “slug” and “status” (published or draft) are optional; an image’s alt text goes in “<field> alt”. The file stays off the published site.',
  sourceChoose: 'Choose a .csv or .json file…',
  exportPath: 'Save the entries to a file',
  exportHint: 'Writes them as CSV or JSON, then reads them from there.',
  exportButton: 'Save to file',
  exported: 'Saved to {path}. Entries are read from it from now on.',

  sectionSchema: 'For search engines',
  schemaHint:
    'Describes the entries as structured data (schema.org JSON-LD): on the pages that list them, and on entry pages.',
  schemaKind: 'The entries are',
  schemaNone: 'Not described',
  schemaProp: 'Property',
  schemaField: 'Field',
  schemaAfterSave: 'Save to see which field goes where (it’s guessed from their names first).',
  kindPerson: 'People (Person)',
  kindService: 'Services (Service)',
  kindProduct: 'Products (Product)',
  kindCreativeWork: 'Work, case studies (CreativeWork)',
  kindArticle: 'Articles, news (Article)',
  kindEvent: 'Events (Event)',
  kindReview: 'Testimonials, reviews (Review)',
  kindQuestion: 'Questions and answers (FAQ)',

  sectionLists: 'Where it shows',
  listsHint: 'Each list is rewritten from the published entries whenever you save.',
  order: 'Order',
  orderOwn: 'As in Entries',
  orderAsc: '{field}, A → Z / low → high',
  orderDesc: '{field}, Z → A / high → low',
  limit: 'Show at most',
  limitHint: 'Empty: all of them.',
  filter: 'Only entries where',
  filterHint: 'For a page that shows one kind (a category).',
  filterField: 'Field to filter on',
  filterNone: 'No filter',
  filterValue: 'equals…',

  sectionPages: 'Entry pages',
  pagesHint:
    'One page per published entry, made from a page of your site used as the design (a sample team member, a sample product).',
  pagesOn: 'Give every entry its own page',
  template: 'Design page',
  templateHint:
    'This page becomes the design and comes off the published site (you can turn it back on in Pages).',
  templateChoose: 'Choose a page…',
  pattern: 'Address',
  patternHint: '{slug} is replaced by each entry’s address name, e.g. /team/{slug}/',
  cardLink: 'Card links open the entry page',
  cardLinkHint: 'This link in the list’s cards goes to the entry’s page instead.',
  cardLinkNone: 'No, keep each entry’s own link',
  placed: {
    one: '{count} of {total} fields placed',
    other: '{count} of {total} fields placed'
  } satisfies Msg,
  pointButton: 'Point at where fields go…',
  pointFirst:
    'Point at where the fields go on the design page, or entry pages will all look like it.',
  saveSettings: 'Save settings',

  pointTitle: 'Entry page design',
  pointPrompt: 'Click where “{field}” goes',
  pointHelpLongtext:
    'Click the column the story goes in (Wider reaches it from a paragraph). Everything in it is replaced by each entry’s story.',
  pointHelpText:
    'Click the heading or paragraph that shows it. Its text is replaced by each entry’s.',
  pointHelpImage: 'Click the picture (or what holds it). Its image is replaced by each entry’s.',
  pointHelpLink: 'Click the link or button. Its address is replaced by each entry’s.',
  pointNoImage: 'There is no image there. Click a picture, or what holds one.',
  pointSkipHint: 'Skip a field to leave it off entry pages.',
  pointSave: 'Save places',

  makeTitle: 'Make this list a collection',
  reading: 'Reading the list…',
  makeIntro:
    '{count} items become entries. From now on you edit them in Collections, and the list on this page is written from them in its own card design.',
  makeAfter: 'Parts that are the same in every item (a “Read more” label) stay part of the card.',
  makeButton: 'Make collection',
  making: 'Making…',
  trLanguage: 'Language',
  trSummary: '{done} of {count} entries fully translated into {language}.',
  trFallback: 'Until an entry is translated, the {language} pages show it in {base}.',
  trPages: 'An entry gets its own page in {language} once something of it is translated.',
  trFromFile:
    'The entries are read from {path}, translations too: add columns like “{column}” there, then read the file again.',
  trMissing: 'Not translated',
  trPartial: 'Partly translated',
  trOutdated: 'Original changed',
  trDone: 'Translated',
  trTranslate: 'Translate',
  trEdit: 'Edit',
  trTitle: '{name} in {language}',
  trFormHint:
    'Leave a field empty to show the original. Names, prices and links that are the same in every language aren’t here (Settings → Fields).',
  trOriginal: 'Original',
  trChangedWas: 'The original changed since this was translated. It was: “{was}”',
  trIn: '{field} in {language}',
  trSameImage: 'The same image',
  trOtherImage: 'Another image for {language}…',
  trUseSame: 'Use the same image',
  trSlug: 'Page address in {language}',
  trSlugHint: 'Empty: the same as the original.',
  trUpToDate: 'Mark as up to date',
  trUpToDateHint: 'The translation is right as it is, although the original changed.',
  trCardTitle: 'Text of the cards',
  trCardHint:
    'Words that are part of the card design rather than of an entry, like “Read more” or a label. Each list on the {language} page shows them as you write them here.',
  trCardSave: 'Save card text',
  trDesignTitle: 'Entry pages',
  trDesignOwn: 'Entry pages in {language} are made from {path}.',
  trDesignShared:
    'Entry pages in {language} are made from {path} with the {language} header, footer and menu. Text of its own (a “Back to all work” link) stays in {base}.',
  trAddress: 'Address: {pattern}',
  trDesignEdit: 'Edit the design',
  trDesignRewrite: 'Update the entry pages',
  trDesignCopy: 'Make a {language} copy to translate…',
  trColumn: 'Translated',
  trColumnOf: '{field} is translated',
  trColumnHint:
    'Translated fields have a value per language. The others (a person’s name, a price, a date) are the same in every language. Links go to the same page in each language when it has one.',
  trPattern: 'Address in {language}',
  trPatternHint: 'Empty: the same address inside the language’s folder.'
}
