import type { Msg } from '../types'

/** Project settings: site details, images, and where the project deploys. */
export default {
  title: 'Project settings',

  // Site
  site: 'Site',
  siteDescription: 'Stored with the site in {path}.',
  siteName: 'Site name',
  baseUrl: 'Base URL',
  baseUrlHint: 'Optional. Your site’s address, e.g. https://example.com. Used for canonical links, the sitemap, RSS and link previews.',
  language: 'Language',
  languageHint: 'Language code, e.g. en, en-US, it, uk.',
  images: 'Images',
  maxWidth: 'Max width (px)',
  quality: 'JPEG / WebP quality',
  qualityHint: 'From 30 to 100.',
  folder: 'Folder',
  folderHint: 'Relative to the site root.',
  pngToJpeg: 'Convert PNG photos without transparency to JPEG',
  blog: 'Blog',
  blogNote: 'Post URLs, the post list address and posts per page are set in Blog → Post URLs.',
  savedSite: 'Saved to .sitecms/site.json.',

  // Deploy
  deploy: 'Deploy',
  deployDescription:
    'Where this project is published. Pick one of your deploy connections (yours, a client’s…). Add connections in {settings}.',
  listWorkers: 'List Workers',
  listPages: 'List Pages projects',
  savedDeploy: 'Deploy settings saved for this project.',
  savedDeployAddress:
    'Deploy settings saved. The base URL is now {address} (change it under Site above).',
  remoteDirPreset:
    'Leave empty: the {name} login already starts in your site’s folder. CraftPages only ever deletes files it uploaded itself.',
  remoteDirPresetAddress:
    'Leave empty: the {name} login already starts in your site’s folder. Saving also sets the base URL to {address}.',
  connection: 'Connection',
  noConnections: 'No connections yet: add one in {settings}.',
  noToken: 'This connection has no API token yet.',
  choose: '— Choose —',
  unknownConnection: 'Unknown connection (set up on another computer?)',
  servers: 'Web hosts (FTP, SFTP, Neocities, statichost.eu)',
  noApiKey: 'This connection has no API key yet.',
  noPassword: 'This connection has no password yet.',
  remoteDir: 'Folder on the server',
  remoteDirHint:
    'Where the site’s files go, usually public_html, www or htdocs. Empty = the folder the login starts in. CraftPages only ever deletes files it uploaded itself.',
  browse: 'Browse…',
  browseLabel: 'Folders on the server',
  browsePath: 'Current folder',
  browseSuggested: 'Hosts usually serve sites from a folder with this name',
  browseEmpty: 'No folders here.',
  browseUse: 'Use {dir}',
  publishAs: 'Publish as',
  targetWorkers: 'Worker (recommended)',
  targetPages: 'Pages project',
  workersHint:
    'What Cloudflare creates by default for new projects: a Worker serves the site’s files. Static files are served for free.',
  pagesHint:
    'For projects that already live on Cloudflare Pages. Adds preview deploys on their own URL.',
  worker: 'Worker',
  workerHint: 'Pick one or type a new name.',
  workerExplain:
    'A new Worker is created on the first publish, at name.your-subdomain.workers.dev. To use your own domain, add it to the Worker in Cloudflare.',
  workersHidden: 'Not listed because publishing would replace their code: {names}.',
  workerPlaceholder: 'my-site',
  pagesProject: 'Pages project',
  pagesProjectPlaceholder: 'List Pages projects to pick one',
  productionBranch: 'Production branch',
  previewBranch: 'Preview branch',
  previewBranchHint: 'Preview deploys get their own URL.',
  neverUpload: 'Never upload',
  neverUploadHint:
    'One pattern per line. * matches within a folder, ** across folders. .sitecms and dot-files are always skipped (except .htaccess when publishing to a server).',
  newProjectName: 'New Pages project name',
  newProjectPlaceholder: 'new-project-name',
  createProject: 'Create Pages project',
  created: 'Created {name} ({subdomain}).',

  // Results of listing projects and Workers
  pagesFound: {
    one: '{count} Pages project in this account.',
    other: '{count} Pages projects in this account.'
  } satisfies Msg,
  noPagesButWorkers: {
    one: 'No Pages projects in this account. It has {count} Worker ({names}), which is a different kind of project. Create a Pages project below, or publish as a Worker.',
    other:
      'No Pages projects in this account. It has {count} Workers ({names}), which are a different kind of project. Create a Pages project below, or publish as a Worker.'
  } satisfies Msg,
  noPages:
    'No Pages projects in this account. Projects created as Workers (the Cloudflare dashboard’s default) don’t show here. Create a Pages project below, or publish as a Worker.',
  workersNoAccess:
    'The token can’t read Workers. In Cloudflare → My Profile → API Tokens, give it Account · Workers Scripts · Edit.',
  workersFound: {
    one: '{count} Worker in this account; CraftPages can publish to {usable}. Pick one or type a new name.',
    other:
      '{count} Workers in this account; CraftPages can publish to {usable}. Pick one or type a new name.'
  } satisfies Msg,
  noWorkers: 'No Workers yet. Type a name: the Worker is created on the first publish.',
  editing: 'Editing',
  codeEditor: 'Show the code editor',
  codeEditorHint:
    'Adds Code next to Edit and Preview, to change the page’s HTML, CSS and JavaScript. Leave it off for people who only edit content.',
  unsavedChanges: 'Unsaved changes',
  // Speed
  speed: 'Speed',
  speedDescription:
    'What publishing does to the copy it uploads, so pages show sooner. The files in your folder stay exactly as they are.',
  speedSaved: 'Speed settings saved. They apply from the next publish.',
  minify: 'Minify CSS and JavaScript',
  minifyHint:
    'Strips spaces and comments from stylesheets and scripts. A file that can’t be minified goes up as it is.',
  longCache: 'Let browsers keep styles, fonts and images for a year',
  longCacheHint:
    'They’re published under addresses that change whenever the file does (/_v/…), so visitors never see an old copy. Scripts keep their address and get ?v=… that changes with them, so a changed script reaches visitors with the page that needs it.',
  longCacheHintServer:
    'They’re published under addresses that change whenever the file does (/_v/…), so visitors never see an old copy. Scripts get ?v=… that changes with them. The year of caching needs Apache’s mod_headers on the server; without it, the copies just work like the originals.',
  inlineCss: 'Put stylesheets into the pages',
  inlineCssHint:
    'A page then shows without waiting for its stylesheets. Best for small ones: every page gets heavier by what it carries, and it isn’t cached between pages. Measured gzipped, per page.',
  inlineCssOff: 'Off',
  inlineCssUpTo: 'Up to {kb} KB per page',
  externalFonts: 'Fonts from other websites',
  noExternalFonts: 'This site doesn’t load fonts from Google Fonts or Bunny Fonts.',
  externalFontsExplain:
    'Each font service costs the first visit two extra connections before any text shows. Self-hosting copies the fonts into assets/fonts and links them from your site instead. They look the same, and the fonts are free to self-host. It’s one step you can undo. Pairs well with putting stylesheets into the pages.',
  fontsFrom: {
    one: 'from {service}, linked by {count} page',
    other: 'from {service}, linked by {count} pages'
  } satisfies Msg,
  fontsHost: 'Self-host',
  fontsHosting: 'Downloading…',
  fontsHosted:
    'Done: {files} font files, declared in {stylesheet}, now linked from {pages} pages and stylesheets. It goes live with the next publish.',
  fontsUndone: 'Undone: the pages link the font service again.',
  domains: 'Custom domains',
  domainsHint:
    'One per line, e.g. example.com and www.example.com. Attached to the Worker on every publish; the domain has to be in this Cloudflare account, and the API token needs Zone · Zone · Read, Zone · DNS · Edit and Zone · Workers Routes · Edit for it.',
  domainsPlaceholder: 'example.com',
  notPages: 'Not pages',
  notPagesHint:
    'HTML files that are browser games, apps or embeds, one pattern per line (games/*/play/**). Published as files, but left out of pages, languages, the SEO check, the sitemap, search and shared parts.',
  responsiveImages: 'Responsive images: smaller sizes and AVIF/WebP for each image',
  responsiveImagesHint:
    'Each JPEG, PNG or WebP on your pages also goes up in a few widths and as AVIF and WebP, and the page offers them with srcset, so phones download an image the size of their screen. Your image files stay as they are. The first publish takes longer while the copies are made; after that only new or changed images are.',
  details: 'Site details',
  detailsDescription:
    'Your business’s name, phone, email, address, opening hours and social links, kept here once. Pages show them where they’re marked, and change everywhere when you change them here: in shared parts and on single pages alike.',
  detailsFound: 'Your site shows: {values}.',
  detailsUseFound: 'Use these',
  detailsName: 'Business name',
  detailsPhone: 'Phone',
  detailsEmail: 'Email',
  detailsStreet: 'Street and number',
  detailsPostalCode: 'Postal code',
  detailsCity: 'City',
  detailsRegion: 'Region or state',
  detailsCountry: 'Country',
  detailsHours: 'Opening hours',
  detailsDays: 'Days',
  detailsOpens: 'Opens',
  detailsCloses: 'Closes',
  detailsAddHours: 'Add hours',
  detailsHoursText: 'Hours as your pages write them',
  detailsHoursTextHint:
    'Leave empty to write them as shown (in each page’s language). Fill it in when your pages say it their own way (“Mon–Fri 9am–6pm”), so CraftPages finds and updates that text.',
  detailsSocials: 'Social profiles',
  detailsSocialsHint:
    'One address per line. Links to a profile on the same network get the new address when it changes.',
  detailsSchemaType: 'Structured data',
  detailsSchemaTypeHint:
    'Describes the business to search engines (name, address, hours, profiles) in the home page’s code.',
  detailsSchemaNone: 'None',
  detailsPriceRange: 'Price range',
  detailsPriceRangeHint: 'Optional, for the structured data: €, €€, $10–30…',
  detailsWhere: 'Where your pages show them',
  detailsWhereExplain:
    'CraftPages finds each saved value on your pages (text, phone and email links, links to your profiles). Mark the places to keep them up to date: a change here then rewrites them on every page.',
  detailsSaveFirst: 'Save first: places are found by the saved values.',
  detailsNowhere: 'None of the saved values appear on your pages yet.',
  detailsColDetail: 'Detail',
  detailsColPlaces: 'Places',
  detailsMarkedCount: {
    one: '{count} kept up to date',
    other: '{count} kept up to date'
  } satisfies Msg,
  detailsFoundCount: {
    one: '{count} found, not marked',
    other: '{count} found, not marked'
  } satisfies Msg,
  detailsNotMarked: 'not marked',
  detailsMark: { one: 'Mark it', other: 'Mark {count}' } satisfies Msg,
  detailsMarkAll: {
    one: 'Mark the place found',
    other: 'Mark all {count} places found'
  } satisfies Msg,
  detailsUnmark: 'Stop updating',
  detailsStructuredData: 'Structured data on the home page',
  detailsSaved: 'Site details saved.',
  detailsSavedPages: {
    one: 'Site details saved; {count} page updated.',
    other: 'Site details saved; {count} pages updated.'
  } satisfies Msg,
  detailsMarked: {
    one: 'Marked on {count} page.',
    other: 'Marked on {count} pages.'
  } satisfies Msg,
  detailsUnmarked: {
    one: 'No longer updated on {count} page.',
    other: 'No longer updated on {count} pages.'
  } satisfies Msg,
  detailsSkipped: {
    one: '{count} page has unsaved edits and was left as it is: {pages}. Save it, then save the details again.',
    other:
      '{count} pages have unsaved edits and were left as they are: {pages}. Save them, then save the details again.'
  } satisfies Msg,
  detailsUndone: 'Undone.'
} satisfies Record<string, Msg>
