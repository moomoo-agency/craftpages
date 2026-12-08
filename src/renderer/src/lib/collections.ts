import type { Key } from '../i18n'
import type { CollectionFieldType, SchemaKind } from '../../../shared/types'

/** How each field type is named in the app. */
export const FIELD_TYPE_LABELS: Record<CollectionFieldType, Key> = {
  text: 'collections.typeText',
  richtext: 'collections.typeRichtext',
  image: 'collections.typeImage',
  link: 'collections.typeLink',
  number: 'collections.typeNumber',
  date: 'collections.typeDate',
  list: 'collections.typeList',
  longtext: 'collections.typeLongtext'
}

/** How each kind of entry is named, for search engines' descriptions. */
export const SCHEMA_KIND_LABELS: Record<SchemaKind, Key> = {
  Person: 'collections.kindPerson',
  Service: 'collections.kindService',
  Product: 'collections.kindProduct',
  CreativeWork: 'collections.kindCreativeWork',
  Article: 'collections.kindArticle',
  Event: 'collections.kindEvent',
  Review: 'collections.kindReview',
  Question: 'collections.kindQuestion'
}
