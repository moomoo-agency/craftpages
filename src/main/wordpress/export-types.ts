/** The files the CraftPages Export plugin writes (format 1): content.json and urls.json. */

export interface WpSite {
  name: string
  description: string
  url: string
  siteUrl: string
  language: string
  permalinkStructure: string
  paginationBase: string
  postsPerPage: number
  showOnFront: 'posts' | 'page'
  pageOnFront: number
  pageForPosts: number
  blockTheme: boolean
  categoryBase: string
  tagBase: string
  siteIcon: string | null
  logo: string | null
}

export interface WpPostType {
  name: string
  label: string
  singular: string
  hierarchical: boolean
  hasArchive: boolean
  archiveUrl: string | null
  rewriteSlug: string
  builtin: boolean
  taxonomies: string[]
  count: number
}

export interface WpTerm {
  id: number
  name: string
  slug: string
  parent: number
  count: number
  description: string
  url: string | null
}

export interface WpTaxonomy {
  name: string
  label: string
  hierarchical: boolean
  postTypes: string[]
  terms: WpTerm[]
}

export interface WpField {
  name: string
  label: string
  type: string
  multiple?: boolean
  choices?: Record<string, string>
  postTypes?: string[]
  subFields?: WpField[]
}

export interface WpFieldGroup {
  source: 'acf' | 'metabox' | 'pods' | 'registered'
  title: string
  postTypes: string[]
  fields: WpField[]
}

export type WpMetaValue = string | number | boolean | null | WpMetaValue[] | { [k: string]: WpMetaValue }

export interface WpEntry {
  id: number
  type: string
  status: 'publish' | 'draft' | 'future' | 'pending' | 'private'
  protected: boolean
  title: string
  slug: string
  url: string | null
  file: string | null
  parent: number
  menuOrder: number
  date: string
  modified: string
  author: string
  excerpt: string
  content: string
  contentHtml: string
  featuredImage: number | null
  template: string
  terms: Record<string, string[]>
  meta: Record<string, WpMetaValue>
  commentStatus: string
  commentCount: number
}

export interface WpAttachment {
  url: string
  file: string | null
  mime: string
  alt: string
  caption: string
  width: number | null
  height: number | null
}

export interface WpMenu {
  name: string
  location: string | null
  items: { id: number; parent: number; title: string; url: string; object: string; target: string }[]
}

export interface WpContent {
  format: number
  generator: string
  site: WpSite
  postTypes: WpPostType[]
  taxonomies: WpTaxonomy[]
  fieldGroups: WpFieldGroup[]
  entries: WpEntry[]
  attachments: Record<string, WpAttachment>
  menus: WpMenu[]
  plugins: { slug: string; name: string; version: string }[]
  comments: { approved: number; openByDefault: boolean }
}

export interface WpUrls {
  format: number
  home: string
  pages: { url: string; kind: string; status: number | null; file: string | null }[]
  assets: Record<string, string>
  missing: string[]
  redirects: Record<string, string>
  problems: { kind: string; url: string; message: string }[]
}
