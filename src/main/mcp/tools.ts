import { readFile } from 'fs/promises'
import { extname } from 'path'
import { previewUrl } from '../editing'
import { ensureFormEmbed, formsList, formsProject } from '../craftforms'
import { LOADER_SRC, embedDiv, embedSnippet, loaderTag } from '../../shared/forms'
import { scanComponents } from '../html/components'
import { pageOutline } from '../html/outline'
import { capture } from '../preview/capture'
import { getSiteSettings } from '../settings'
import { getWorkspace, requireRoot } from '../state'
import { listFiles, resolveInWorkspace } from '../workspace'
import { GUIDES } from '../guides'
import {
  afterWrite,
  applyEntries,
  applyTranslations,
  collectionLanguages,
  planCollection,
  readCollection,
  readCollections,
  summaryOf,
  writeCollection
} from '../collections'
import { getSelection } from './selection'
import { proposalPreviewUrl } from './previews'
import {
  createProposal,
  getProposal,
  isAutoAccept,
  listProposals,
  waitForDecision,
  type ChangeOp
} from './proposals'
import type {
  Collection,
  CollectionUpdate,
  FieldValue,
  FormsList,
  Proposal
} from '../../shared/types'
import { translatable, translationState } from '../../shared/collection-languages'

export type ToolContent =
  { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }

export interface ToolContext {
  client: string
}

interface Tool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: Record<string, unknown>
  run: (args: Record<string, unknown>, context: ToolContext) => Promise<ToolContent[] | string>
}

const TEXT_EXTENSIONS = new Set([
  '.html', '.htm', '.css', '.js', '.mjs', '.json', '.xml', '.txt', '.md', '.svg', '.webmanifest', ''
]) // prettier-ignore

const json = (value: unknown): string => JSON.stringify(value, null, 2)

function str(args: Record<string, unknown>, name: string, required = true): string {
  const value = args[name]
  if (typeof value === 'string') return value
  if (value === undefined && !required) return ''
  throw new Error(`${name} must be a string`)
}

function num(
  args: Record<string, unknown>,
  name: string,
  fallback: number,
  min: number,
  max: number
): number {
  const value = args[name] === undefined ? fallback : Number(args[name])
  if (!Number.isFinite(value)) throw new Error(`${name} must be a number`)
  return Math.min(max, Math.max(min, Math.round(value)))
}

function summary(proposal: Proposal): Record<string, unknown> {
  return {
    id: proposal.id,
    title: proposal.title,
    status: proposal.status,
    reason: proposal.reason,
    files: proposal.files.map((file) => ({
      path: file.path,
      change: file.before === null ? 'create' : file.after === null ? 'delete' : 'modify'
    }))
  }
}

export const INSTRUCTIONS = `CraftPages is a desktop editor for a plain-HTML static site (no build step, no templating: every page is a complete HTML file). You are connected to the one project (site folder) the user has open. It can change while you work: WebSocket clients get a project_switched notice, and proposals for another project are refused, so call site_info again when a proposal is refused for that reason.

- Read with list_pages, list_files, read_file and page_outline (a tag tree with line numbers). get_selection returns what the user last clicked in the page editor.
- Start with site_info. Every propose_change must name that project; changes to any other project are refused.
- You cannot write files directly. Call propose_change: the user sees a diff and a live preview, then accepts or rejects it. Use get_proposal with wait_seconds to wait for the decision.
- Keep edits minimal and exact: an "edit" replaces old_text with new_text, and old_text must match the file exactly once. Keep untouched markup byte-identical.
- Header, footer and nav are copied into every page; list_components shows which blocks repeat, and a change to one usually belongs on every page that has it.
- render_preview returns a screenshot of a page, optionally with a pending proposal applied, so you can check your work visually.
- Some features are built into CraftPages (e.g. site search, forms). Before adding one, call list_guides and read the matching guide with get_guide, and follow it instead of building your own.
- Lists on pages marked data-craftpages-collection, and elements marked data-craftpages-value, are written from a collection's entries: don't edit them in the HTML (it is overwritten). Read them with list_collections and get_entries, and change them with update_entries.`

/** The AI connection is app-wide, but it may only ever change the project that is open now. */
function checkProject(args: Record<string, unknown>): void {
  const workspace = getWorkspace()
  if (!workspace) throw new Error('No project is open in CraftPages.')
  const named = str(args, 'project', false)
  if (!named)
    throw new Error(
      'Pass "project" (from site_info) so the change can be checked against the open project.'
    )
  if (named !== workspace.folder && named !== workspace.root) {
    throw new Error(
      `The open project is "${workspace.folder}", not "${named}". The user may have switched projects: call site_info and re-read the files before proposing.`
    )
  }
}

export const TOOLS: Tool[] = [
  {
    name: 'site_info',
    description:
      'The open site: folder name, page count, base URL, its languages (one folder each; the one at the root is the default) and whether proposals are auto-accepted.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    run: async () => {
      const workspace = getWorkspace()
      if (!workspace) return 'No project is open in CraftPages.'
      const site = await getSiteSettings(workspace.root)
      return json({
        project: workspace.folder,
        folder: workspace.root,
        siteName: site.siteName,
        baseUrl: site.baseUrl,
        pages: workspace.pages.length,
        languages: site.languages.length
          ? site.languages.map((l) => ({ code: l.code, name: l.name, folder: l.path || '/' }))
          : undefined,
        autoAccept: isAutoAccept()
      })
    }
  },
  {
    name: 'list_guides',
    description:
      'Features CraftPages provides (e.g. site search), each with a guide on how to add it to the site. Check here before building a feature yourself.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    run: async () =>
      json(
        Object.entries(GUIDES).map(([name, guide]) => ({
          name,
          title: guide.title,
          summary: guide.summary
        }))
      )
  },
  {
    name: 'get_guide',
    description: 'How a CraftPages feature works and how to add it to the site (markdown).',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Guide name from list_guides, e.g. "search"' }
      },
      required: ['name']
    },
    annotations: { readOnlyHint: true },
    run: async (args) => {
      const guide = GUIDES[str(args, 'name')]
      if (!guide) throw new Error(`No guide named ${str(args, 'name')}. See list_guides.`)
      return guide.text
    }
  },
  {
    name: 'list_forms',
    description:
      'CraftForms forms for this project: the connected account (if any), the website its forms are made for and whether that website is authorised, the account\'s forms, and every form embed already on the site (hosted or self-hosted). Read the "forms" guide first.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    run: async () => {
      const root = requireRoot()
      const project = await formsProject(root)
      const account = project.accounts.find((a) => a.id === project.account) ?? null
      let list: FormsList | null = null
      let listError = ''
      if (account && project.domain) {
        list = await formsList(root, project.domain).catch((error: Error) => {
          listError = error.message
          return null
        })
      }
      return json({
        account: account ? { email: account.email, plan: account.plan } : null,
        website: project.domain || null,
        siteAddress: project.siteDomain || null,
        websiteStatus: list?.requested?.status ?? null,
        quota: list?.quota ?? null,
        error: listError || undefined,
        forms: (list?.forms ?? []).map((form) => ({
          id: form.id,
          title: form.title,
          published: form.published,
          embeddable: form.embeddable,
          onWebsite: Boolean(list?.requested?.keys[form.id])
        })),
        embedsOnSite: project.embeds.map((embed) => ({
          page: embed.path,
          index: embed.index,
          source: embed.source,
          site: embed.site,
          form: embed.title,
          website: embed.domain,
          hasLoader: embed.hasLoader,
          settings: embed.settings
        }))
      })
    }
  },
  {
    name: 'form_snippet',
    description:
      "The exact CraftForms snippet for one of the account's forms on the project's website, ready to insert with propose_change. Refuses when that would use a new website slot of the user's plan (the user inserts that first form from the Forms view). With \"page\", also says whether that page already has the loader script.",
    inputSchema: {
      type: 'object',
      properties: {
        form_id: { type: 'string', description: 'A form id from list_forms' },
        page: { type: 'string', description: 'The page it goes on, e.g. "contact.html" (optional)' }
      },
      required: ['form_id']
    },
    run: async (args) => {
      const root = requireRoot()
      const formId = str(args, 'form_id')
      const project = await formsProject(root)
      if (!project.account)
        throw new Error('No CraftForms account for this project. The user connects one in Forms.')
      if (!project.domain)
        throw new Error('No website chosen for forms. The user sets it in Forms.')
      const list = await formsList(root, project.domain)
      const status = list.requested?.status
      if (status !== 'authorised') {
        throw new Error(
          status === 'over_limit'
            ? `The plan has no free website for ${project.domain}. The user upgrades or frees one in Forms.`
            : `${project.domain} isn't one of the account's websites yet; adding it uses a slot of the plan. Ask the user to insert this first form from the Forms view.`
        )
      }
      const { key } = await ensureFormEmbed(root, formId, project.domain)
      const page = str(args, 'page', false)
      let pageHasLoader: boolean | null = null
      if (page) {
        const source = await readFile(resolveInWorkspace(root, page), 'utf8')
        pageHasLoader = new RegExp(LOADER_SRC.source, 'i').test(source)
      }
      return json({
        website: project.domain,
        snippet: embedSnippet(key, list.loaderUrl),
        div: embedDiv(key),
        loader: loaderTag(list.loaderUrl),
        pageHasLoader,
        note: 'Insert "div" where the form goes; add "loader" once per page, only when the page has none.'
      })
    }
  },
  {
    name: 'list_pages',
    description: 'Every HTML page of the site with its <title> and size.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    run: async () => {
      requireRoot()
      return json(getWorkspace()!.pages)
    }
  },
  {
    name: 'list_files',
    description: 'Every file of the site (HTML, CSS, JS, images…), optionally only under a folder.',
    inputSchema: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: 'Folder relative to the site root, e.g. "assets"' }
      }
    },
    annotations: { readOnlyHint: true },
    run: async (args) => {
      const root = requireRoot()
      const dir = str(args, 'dir', false).replace(/^\/+|\/+$/g, '')
      if (dir) resolveInWorkspace(root, dir)
      const files = await listFiles(root)
      return json(files.filter((file) => !dir || file.path.startsWith(dir + '/')))
    }
  },
  {
    name: 'read_file',
    description:
      'Reads a text file of the site (HTML, CSS, JS, JSON, XML, SVG…). Optionally a line range. Use the exact text you read as old_text in propose_change.',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Relative to the site root, e.g. "index.html" or "assets/site.css"'
        },
        start_line: { type: 'number', description: '1-based first line (optional)' },
        end_line: { type: 'number', description: 'Last line, inclusive (optional)' }
      },
      required: ['path']
    },
    annotations: { readOnlyHint: true },
    run: async (args) => {
      const root = requireRoot()
      const path = str(args, 'path')
      if (!TEXT_EXTENSIONS.has(extname(path).toLowerCase())) {
        throw new Error(`${path} is not a text file. Use render_preview to see images.`)
      }
      const text = await readFile(resolveInWorkspace(root, path), 'utf8')
      if (args.start_line === undefined && args.end_line === undefined) return text
      const lines = text.split('\n')
      const start = num(args, 'start_line', 1, 1, lines.length)
      const end = num(args, 'end_line', lines.length, start, lines.length)
      return lines.slice(start - 1, end).join('\n')
    }
  },
  {
    name: 'page_outline',
    description:
      'The <body> of a page as an indented tag tree (tag#id.classes, source line, short text) so you can locate markup without reading the whole file.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        max_depth: { type: 'number', description: 'Default 8' }
      },
      required: ['path']
    },
    annotations: { readOnlyHint: true },
    run: async (args) => {
      const root = requireRoot()
      const source = await readFile(resolveInWorkspace(root, str(args, 'path')), 'utf8')
      return pageOutline(source, num(args, 'max_depth', 8, 1, 40))
    }
  },
  {
    name: 'list_components',
    description:
      'Blocks repeated across pages (header, footer, nav, shared sections), with the pages that contain each. Variants = same block with different content on some pages. On a site with languages each language has its own groups (language = its code).',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    run: async () => {
      const root = requireRoot()
      const groups = await scanComponents(
        root,
        getWorkspace()!.pages.map((page) => page.path)
      )
      return json(
        groups.map((group) => ({
          label: group.label,
          ...(group.language ? { language: group.language } : {}),
          pages: group.pages,
          identical: group.variants.length === 1,
          variants:
            group.variants.length > 1 ? group.variants.map((variant) => variant.pages) : undefined
        }))
      )
    }
  },
  {
    name: 'get_selection',
    description:
      'What the user last clicked in the CraftPages page editor: page, CSS selector, tag, text and HTML.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    run: async () =>
      json(getSelection() ?? { selection: null, hint: 'The user has not selected anything yet.' })
  },
  {
    name: 'render_preview',
    description:
      'Screenshot of a page as rendered by the local preview server. Pass proposal_id to see the page with a pending proposal applied.',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Page path, e.g. "index.html" or "privacy/index.html"'
        },
        width: {
          type: 'number',
          description: 'Viewport width in px (default 1280; 390 for mobile)'
        },
        height: { type: 'number', description: 'Viewport height in px (default 900)' },
        full_page: { type: 'boolean', description: 'Capture the whole page height (max 8000 px)' },
        proposal_id: { type: 'string' }
      },
      required: ['path']
    },
    annotations: { readOnlyHint: true },
    run: async (args) => {
      requireRoot()
      const path = str(args, 'path')
      const proposal = str(args, 'proposal_id', false)
      const url = proposal ? await proposalPreviewUrl(proposal, path) : await previewUrl(path)
      const width = num(args, 'width', 1280, 320, 2560)
      const height = num(args, 'height', 900, 300, 4000)
      const image = await capture(url, width, height, args.full_page === true)
      return [
        { type: 'image', data: image.toString('base64'), mimeType: 'image/jpeg' },
        {
          type: 'text',
          text: `${path} at ${width}px${proposal ? ` with proposal ${proposal}` : ''}`
        }
      ]
    }
  },
  {
    name: 'propose_change',
    description:
      'Proposes changes to one or more site files. Nothing is written until the user accepts. Actions: "edit" (exact find/replace edits on an existing file), "write" (create or overwrite a whole file, e.g. a new template page), "delete". Returns the proposal id.',
    inputSchema: {
      type: 'object',
      properties: {
        project: {
          type: 'string',
          description:
            'The project you are changing, exactly as site_info returns it. Refused if the user has since opened another project.'
        },
        title: {
          type: 'string',
          description: 'Short summary the user sees, e.g. "Add FAQ section to pricing page"'
        },
        description: { type: 'string', description: 'Why, and anything the user should check' },
        changes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              action: { type: 'string', enum: ['edit', 'write', 'delete'] },
              edits: {
                type: 'array',
                description: 'For "edit": applied in order',
                items: {
                  type: 'object',
                  properties: {
                    old_text: {
                      type: 'string',
                      description: 'Exact current text; must be unique unless replace_all'
                    },
                    new_text: { type: 'string' },
                    replace_all: { type: 'boolean' }
                  },
                  required: ['old_text', 'new_text']
                }
              },
              content: { type: 'string', description: 'For "write": the full new file contents' }
            },
            required: ['path', 'action']
          }
        }
      },
      required: ['project', 'title', 'changes']
    },
    run: async (args, context) => {
      // The AI connection is app-wide, but it may only ever change the project that is open now.
      const workspace = getWorkspace()
      if (!workspace) throw new Error('No project is open in CraftPages.')
      const named = str(args, 'project', false)
      if (!named)
        throw new Error(
          'Pass "project" (from site_info) so the change can be checked against the open project.'
        )
      if (named !== workspace.folder && named !== workspace.root) {
        throw new Error(
          `The open project is "${workspace.folder}", not "${named}". The user may have switched projects: call site_info and re-read the files before proposing.`
        )
      }
      const proposal = await createProposal(
        str(args, 'title'),
        str(args, 'description', false),
        context.client,
        args.changes as ChangeOp[]
      )
      const note =
        proposal.status === 'pending'
          ? 'Waiting for the user to accept or reject it in CraftPages. Call get_proposal with wait_seconds to wait.'
          : `Auto-accept is on: ${proposal.status}.`
      return `${json(summary(proposal))}\n\n${note}`
    }
  },
  {
    name: 'get_proposal',
    description:
      'Status of a proposal (pending / accepted / rejected / reverted / failed) and the reason given. With wait_seconds, waits up to that long for the user to decide.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        wait_seconds: { type: 'number', description: '0–300, default 0' }
      },
      required: ['id']
    },
    annotations: { readOnlyHint: true },
    run: async (args) => {
      const id = str(args, 'id')
      getProposal(id)
      return json(summary(await waitForDecision(id, num(args, 'wait_seconds', 0, 0, 300))))
    }
  },
  {
    name: 'list_collections',
    description:
      "Collections of the site: sets of entries with the same fields (team members, products, prices). Each is shown in lists on pages (written from the entries in the page's own card design) and optionally on one page per entry. Returns each collection's id, name, fields and where it shows.",
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    run: async () => {
      const root = requireRoot()
      const all = await readCollections(root)
      const languages = await Promise.all(all.map((c) => collectionLanguages(root, c.id)))
      return json(
        all.map((collection, i) => ({
          ...summaryOf(collection),
          // On a site with languages: the values are in `language`; get_entries with another
          // language shows its translations, update_entries with it changes them.
          ...(languages[i].languages.length
            ? {
                language: languages[i].base,
                otherLanguages: languages[i].languages
                  .map((l) => l.code)
                  .filter((code) => code !== languages[i].base),
                translatedFields: collection.fields.filter(translatable).map((f) => f.key)
              }
            : {}),
          titleField: collection.titleField,
          fields: collection.fields,
          entryPages: collection.entryPages
            ? { pattern: collection.entryPages.pattern, template: collection.entryPages.template }
            : null,
          // Entries kept in a .csv/.json file of the site: changed there, not with update_entries.
          sourceFile: collection.source?.path ?? null,
          schemaType: collection.schema?.type ?? null
        }))
      )
    }
  },
  {
    name: 'get_entries',
    description:
      'Every entry of a collection, in order: id, slug, status (published or draft) and values by field key. Text and rich text (inline HTML), link (an address), number, date (YYYY-MM-DD), list (one item per line) and long text (paragraphs split by a blank line, "## " headings, "- " lists, "> " quotes) values are strings; image values are { src, alt } with a root-absolute src. With `language` (another language of the site, see list_collections): each entry\'s translatable original values, its translation into that language, and what is missing or changed since it was translated; plus the cards\' own text (cardTexts, e.g. "Read more") to translate.',
    inputSchema: {
      type: 'object',
      properties: {
        collection: { type: 'string', description: 'Collection id' },
        language: {
          type: 'string',
          description: 'A language code of the site: show the translations into it'
        }
      },
      required: ['collection']
    },
    annotations: { readOnlyHint: true },
    run: async (args) => {
      const root = requireRoot()
      const collection = await readCollection(root, str(args, 'collection'))
      const language = str(args, 'language', false)
      if (language) return json(await translationView(root, collection, language))
      return json({
        fields: collection.fields,
        titleField: collection.titleField,
        entries: collection.entries.map(({ id, slug, status, values }) => ({
          id,
          slug,
          status,
          values
        }))
      })
    }
  },
  {
    name: 'update_entries',
    description:
      "Adds, changes or removes entries of a collection. Nothing is written until the user accepts: the pages that change (lists, entry pages, redirects) become one proposal, and the entries are saved when it is accepted. An item with an id changes that entry (only the values given change); one without an id is added at the end. Use only the collection's field keys. Images must be files of the site (list_files). With `language`: translates instead. Each item needs an id and gives translated values (only the collection's translatedFields; for an image give { src: '', alt } to translate its alt text only) and optionally the entry's slug in that language; `card_texts` translates the cards' own text (keys from get_entries with that language). Translate into the language's own words; keep inline HTML and Markdown marks of the original.",
    inputSchema: {
      type: 'object',
      properties: {
        project: {
          type: 'string',
          description: 'The project you are changing, exactly as site_info returns it.'
        },
        collection: { type: 'string', description: 'Collection id' },
        title: { type: 'string', description: 'Short summary the user sees' },
        description: { type: 'string' },
        entries: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'An existing entry; leave out to add one' },
              slug: {
                type: 'string',
                description: 'Its page address name; made from the name when empty'
              },
              status: { type: 'string', enum: ['published', 'draft'] },
              values: { type: 'object', description: 'Values by field key' }
            }
          }
        },
        remove: {
          type: 'array',
          items: { type: 'string' },
          description: 'Ids of entries to delete'
        },
        language: {
          type: 'string',
          description: 'Translate into this language of the site: `entries` then carry translations'
        },
        card_texts: {
          type: 'object',
          description:
            'With language: the cards\' own text, { "<list id>": { "<key>": "<translated text>" } }'
        }
      },
      required: ['project', 'collection', 'title']
    },
    run: async (args, context) => {
      checkProject(args)
      const root = requireRoot()
      const before = await readCollection(root, str(args, 'collection'))
      const language = str(args, 'language', false)
      if (language) {
        const collection = translated(before, language, args)
        return proposeCollection(root, before, collection, args, context)
      }
      if (before.source)
        throw new Error(
          `The entries of "${before.name}" are read from the file ${before.source.path}. Change that file instead (propose_change), and ask the user to press "Read the file again" in Collections.`
        )
      const changes = (Array.isArray(args.entries) ? args.entries : []) as {
        id?: string
        slug?: string
        status?: 'published' | 'draft'
        values?: Record<string, FieldValue>
      }[]
      const remove = new Set(Array.isArray(args.remove) ? (args.remove as string[]) : [])
      for (const id of remove)
        if (!before.entries.some((entry) => entry.id === id))
          throw new Error(`No entry with id ${id}`)
      const keys = new Set(before.fields.map((field) => field.key))
      const entries: NonNullable<CollectionUpdate['entries']> = before.entries
        .filter((entry) => !remove.has(entry.id))
        .map(({ id, slug, status, values }) => ({ id, slug, status, values }))
      for (const change of changes) {
        for (const key of Object.keys(change.values ?? {}))
          if (!keys.has(key))
            throw new Error(`Unknown field "${key}". Fields: ${[...keys].join(', ')}`)
        if (change.id) {
          const entry = entries.find((e) => e.id === change.id)
          if (!entry) throw new Error(`No entry with id ${change.id}`)
          entry.values = { ...entry.values, ...(change.values ?? {}) }
          if (change.status) entry.status = change.status
          if (change.slug !== undefined) entry.slug = change.slug
        } else {
          entries.push({
            slug: change.slug ?? '',
            status: change.status ?? 'published',
            values: change.values ?? {}
          })
        }
      }
      const collection = structuredClone(before)
      applyEntries(before, collection, entries)
      return proposeCollection(root, before, collection, args, context)
    }
  },
  {
    name: 'list_proposals',
    description: 'Proposals made in this app session, newest first, with their status.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    run: async () => json(listProposals().map(summary))
  }
]

/** A collection's changed entries as one proposal: the pages they change, saved on accept. */
async function proposeCollection(
  root: string,
  before: Collection,
  collection: Collection,
  args: Record<string, unknown>,
  context: ToolContext
): Promise<string> {
  const plan = await planCollection(root, collection)
  if (!plan.writes.length) {
    await writeCollection(root, collection)
    return 'Saved. No page shows these entries yet (drafts, or pages with unsaved edits), so no page changed.'
  }
  const proposal = await createProposal(
    str(args, 'title'),
    str(args, 'description', false),
    context.client,
    plan.writes.map((write) =>
      write.content === null
        ? { path: write.path, action: 'delete' as const }
        : { path: write.path, action: 'write' as const, content: String(write.content) }
    ),
    {
      accepted: async () => {
        await writeCollection(root, collection)
        await afterWrite(root)
      },
      reverted: () => writeCollection(root, before)
    }
  )
  const kept = plan.kept.length
    ? ` ${plan.kept.join(', ')} has unsaved edits and will update when the user saves the collection again.`
    : ''
  const note =
    proposal.status === 'pending'
      ? 'Waiting for the user to accept or reject it in CraftPages. Call get_proposal with wait_seconds to wait.'
      : `Auto-accept is on: ${proposal.status}.`
  return `${json(summary(proposal))}\n\n${note}${kept}`
}

/** What get_entries shows for one language: originals, translations and their state. */
async function translationView(
  root: string,
  collection: Collection,
  language: string
): Promise<unknown> {
  const info = await collectionLanguages(root, collection.id)
  if (!info.languages.some((l) => l.code === language))
    throw new Error(`"${language}" isn't one of the site's languages.`)
  if (language === info.base)
    throw new Error(
      `The values of "${collection.name}" are in ${language} already: call get_entries without a language.`
    )
  const fields = collection.fields.filter(translatable)
  const pick = (values: Record<string, FieldValue> | undefined): Record<string, FieldValue> =>
    Object.fromEntries(
      fields.filter((f) => values?.[f.key] !== undefined).map((f) => [f.key, values![f.key]])
    )
  return {
    language,
    originalLanguage: info.base,
    translatedFields: fields,
    entries: collection.entries.map((entry) => {
      const translation = entry.translations?.[language]
      const state = translationState(collection, entry, language)
      return {
        id: entry.id,
        slug: entry.slug,
        status: entry.status,
        original: pick(entry.values),
        translation: translation
          ? { values: pick(translation.values), slug: translation.slug ?? '' }
          : null,
        state: state.state,
        missing: state.missing,
        // The originals that changed since they were translated: update those translations.
        changed: state.changed.map((key) => ({
          field: key,
          translatedFrom: translation?.from[key]
        }))
      }
    }),
    cardTexts: info.lists
      .filter((list) => list.texts.length && list.pages[language])
      .map((list) => ({
        list: list.id,
        page: list.pages[language],
        texts: list.texts.map(({ key, text }) => ({
          key,
          original: text,
          translation:
            collection.lists.find((l) => l.id === list.id)?.wording?.[language]?.[key] ?? ''
        }))
      }))
  }
}

/** update_entries with a language: the collection with those translations and card texts. */
function translated(
  before: Collection,
  language: string,
  args: Record<string, unknown>
): Collection {
  if (before.source)
    throw new Error(
      `The entries of "${before.name}" are read from the file ${before.source.path}. Add translation columns there (like title.${language}) with propose_change, and ask the user to press "Read the file again" in Collections.`
    )
  const collection = structuredClone(before)
  const keys = new Set(before.fields.filter(translatable).map((f) => f.key))
  const changes = (Array.isArray(args.entries) ? args.entries : []) as {
    id?: string
    slug?: string
    values?: Record<string, FieldValue>
  }[]
  const entries = changes.map((change) => {
    const entry = before.entries.find((e) => e.id === change.id)
    if (!entry) throw new Error(`No entry with id ${change.id ?? '(none)'}: translations need one.`)
    for (const key of Object.keys(change.values ?? {}))
      if (!keys.has(key))
        throw new Error(
          `"${key}" isn't translated (the same in every language) or isn't a field. Translated fields: ${[...keys].join(', ')}`
        )
    const translation = entry.translations?.[language]
    return {
      id: entry.id,
      values: { ...translation?.values, ...(change.values ?? {}) },
      slug: change.slug ?? translation?.slug
    }
  })
  applyTranslations(before, collection, { language, entries })
  const cards = args.card_texts
  if (cards && typeof cards === 'object') {
    for (const [listId, texts] of Object.entries(cards as Record<string, Record<string, string>>)) {
      const list = collection.lists.find((l) => l.id === listId)
      if (!list) throw new Error(`No list ${listId} in "${before.name}".`)
      list.wording = {
        ...list.wording,
        [language]: { ...list.wording?.[language], ...texts }
      }
    }
  }
  return collection
}
