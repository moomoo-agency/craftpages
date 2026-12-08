import type { CollectionFieldType, SchemaKind } from './types'

/** What a collection's entries can say to search engines (schema.org), per kind of entry. */
export interface SchemaProp {
  prop: string
  types: CollectionFieldType[]
  /** Field labels or keys that suggest this property. */
  guess: RegExp
}

const TEXTS: CollectionFieldType[] = ['text', 'richtext', 'list']
/** Texts for a whole body (a case study's story, an answer). */
const BODIES: CollectionFieldType[] = ['longtext', 'richtext', 'text']

/** What each kind of entry can say, in the order the settings show it. */
export const SCHEMA_PROPS: Record<SchemaKind, SchemaProp[]> = {
  Person: [
    { prop: 'name', types: TEXTS, guess: /^(name|title|full name)$/i },
    { prop: 'jobTitle', types: TEXTS, guess: /role|position|job|description|function/i },
    { prop: 'description', types: TEXTS, guess: /bio|about|summary/i },
    { prop: 'image', types: ['image'], guess: /./ },
    { prop: 'email', types: ['text', 'link'], guess: /mail/i },
    { prop: 'telephone', types: ['text', 'link'], guess: /phone|tel/i },
    { prop: 'sameAs', types: ['link'], guess: /linkedin|profile|social|web/i }
  ],
  Service: [
    { prop: 'name', types: TEXTS, guess: /^(name|title)$/i },
    { prop: 'description', types: TEXTS, guess: /lead|summary|description|intro/i },
    { prop: 'image', types: ['image'], guess: /./ },
    { prop: 'price', types: ['text', 'number'], guess: /fee|price|cost|rate/i },
    { prop: 'serviceType', types: ['text'], guess: /type|category/i },
    { prop: 'audience', types: TEXTS, guess: /usually for|audience|for whom|who/i }
  ],
  Product: [
    { prop: 'name', types: TEXTS, guess: /^(name|title)$/i },
    { prop: 'description', types: TEXTS, guess: /description|summary|lead/i },
    { prop: 'image', types: ['image'], guess: /./ },
    { prop: 'price', types: ['text', 'number'], guess: /price|cost/i },
    { prop: 'sku', types: ['text'], guess: /sku|code|ref/i },
    { prop: 'brand', types: ['text'], guess: /brand|maker/i }
  ],
  CreativeWork: [
    { prop: 'name', types: TEXTS, guess: /^(name|title)$/i },
    { prop: 'description', types: TEXTS, guess: /description|summary|lead/i },
    { prop: 'image', types: ['image'], guess: /./ },
    { prop: 'about', types: ['text'], guess: /category|service|topic/i },
    { prop: 'datePublished', types: ['date', 'text', 'number'], guess: /date|year/i },
    { prop: 'text', types: ['longtext'], guess: /story|body|content|text/i }
  ],
  Article: [
    { prop: 'headline', types: TEXTS, guess: /^(name|title|headline)$/i },
    { prop: 'description', types: TEXTS, guess: /description|summary|excerpt|lead/i },
    { prop: 'image', types: ['image'], guess: /./ },
    { prop: 'datePublished', types: ['date', 'text'], guess: /date|published/i },
    { prop: 'author', types: ['text'], guess: /author|by/i },
    { prop: 'articleBody', types: ['longtext'], guess: /body|story|content|text/i }
  ],
  Event: [
    { prop: 'name', types: TEXTS, guess: /^(name|title)$/i },
    { prop: 'description', types: TEXTS, guess: /description|summary/i },
    { prop: 'image', types: ['image'], guess: /./ },
    { prop: 'startDate', types: ['date', 'text'], guess: /date|start|when/i },
    { prop: 'location', types: ['text'], guess: /where|venue|location|place|city/i }
  ],
  Review: [
    { prop: 'reviewBody', types: [...TEXTS, 'longtext'], guess: /quote|review|description|text/i },
    { prop: 'author', types: ['text'], guess: /^(name|author|by)/i },
    { prop: 'reviewRating', types: ['number', 'text'], guess: /rating|stars|score/i }
  ],
  Question: [
    { prop: 'name', types: TEXTS, guess: /question|^title$|summary/i },
    { prop: 'acceptedAnswer', types: BODIES, guess: /answer|description|text/i }
  ]
}
