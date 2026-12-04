import type { Msg } from '../types'

/** The post editor (views/PostEditor), its status pill and the blog's own blocks. */
export default {
  // Toolbar
  back: 'All posts',
  stateUnsaved: 'Unsaved changes',
  stateNew: 'Not saved yet',
  stateSaved: 'Saved {date}',
  backToEditor: 'Back to editor',
  unschedule: 'Unschedule',
  unpublish: 'Unpublish',
  update: 'Update',
  saveDraft: 'Save draft',
  schedule: 'Schedule',
  publish: 'Publish',
  goesLive: 'Goes live on {date}',

  // Confirm bar
  leaveMessage: 'You have unsaved changes.',
  keepEditing: 'Keep editing',
  discardChanges: 'Discard changes',
  saveAndLeave: 'Save and leave',
  confirmDelete: 'Delete “{title}”? The post file is kept in .sitecms/trash.',
  confirmDeletePublished:
    'Delete “{title}”? Its page is removed from the site and its URL redirects to the post list. The post file is kept in .sitecms/trash.',
  untitled: 'Untitled',
  deletePost: 'Delete post',
  deletePostConfirm: 'Delete post…',

  // Save results
  scheduledFor:
    'Scheduled for {date} at {path}. CraftPages publishes it then while the app is running, even with the window closed. If the computer is off or asleep, it goes out when it’s back on.',
  publishedAt: 'Published at {path}',
  unpublished:
    'Unpublished: the page was removed from the site, and its URL now redirects to the post list.',
  updated: 'Updated on the site.',
  draftSaved: 'Draft saved.',
  filesWritten: { one: '{count} file written.', other: '{count} files written.' } satisfies Msg,
  filesRemoved: { one: '{count} file removed.', other: '{count} files removed.' } satisfies Msg,
  deployHint: 'To put it online, use “{action}”.',

  // Canvas
  previewTitle: 'Post preview',
  titleLabel: 'Post title',
  titlePlaceholder: 'Add title',
  bodyPlaceholder: 'Start writing, or type / to choose a block',

  // Sidebar
  tabsLabel: 'Post settings',
  tabPost: 'Post',
  tabBlock: 'Block',
  languageLabel: 'Language',
  languageHint:
    'Its address is in the language’s folder. The buttons open its versions in other languages, or create one (+).',
  languageHintNew:
    'Its address is in the language’s folder. Save it once to translate it into other languages.',
  versions: 'Versions in other languages',
  translateTip: 'Translate into {language}: a draft copy of the saved post, linked to it',
  slugLabel: 'URL',
  slugHintPublished: 'Changing it moves the page; the old URL redirects to the new one.',
  slugHintManual: 'Lowercase letters, digits and dashes.',
  slugHintAuto: 'Follows the title until you edit it.',
  dateLabel: 'Publish date',
  dateHintFuture: 'A future date: “Publish” becomes “Schedule”, and the post goes live then.',
  tagsLabel: 'Tags',
  tagsPlaceholder: 'Add a tag and press Enter',
  removeTag: 'Remove tag {tag}',
  tagsHint: 'Each tag gets a page that lists its posts.',
  tagsHintExample: 'Each tag gets a page that lists its posts, e.g. {path}.',
  coverLabel: 'Cover image',
  noCover: 'No cover image',
  chooseCover: 'Choose image…',
  changeCover: 'Change image…',
  coverHint: 'Shown on the post card and as the image for social sharing.',
  altLabel: 'Alt text',
  altPlaceholder: 'Describe the image',
  altHint: 'Read aloud to people who can’t see the image.',
  excerptLabel: 'Excerpt',
  excerptHint: {
    one: '{count} character (aim for 70–160). Shown on the post card and in the feed, and as the meta description unless you set one below. Leave empty to use the first words of the post.',
    other:
      '{count} characters (aim for 70–160). Shown on the post card and in the feed, and as the meta description unless you set one below. Leave empty to use the first words of the post.'
  } satisfies Msg,
  shareCropLabel: 'Drag the picture to choose what the card shows',
  shareCropReset: 'Centre',
  socialLabel: 'Social image',
  noSocial: 'No image: shares show none',
  chooseSocial: 'Use another image…',
  useCover: 'Use the cover',
  socialHint:
    'Shown when the post is shared on social networks and in chats. Cropped to 1200×630 when it isn’t that shape.',
  socialFromCover:
    'Shares show the cover. Pick another image to show something else; it’s cropped to 1200×630 when it isn’t that shape.',
  socialFromDefault:
    'Shares show the site’s default image (set in SEO). Pick one for this post; it’s cropped to 1200×630 when it isn’t that shape.',
  seoHeading: 'Search & social',
  noDescription: 'No description.',
  seoTitleLabel: 'SEO title',
  seoTitleHint: {
    one: '{count} character. Leave empty to use the post title.',
    other: '{count} characters. Leave empty to use the post title.'
  } satisfies Msg,
  seoDescriptionLabel: 'Meta description',
  seoDescriptionHint: {
    one: '{count} character (aim for 70–160). Shown in search results and when the post is shared. Leave empty to use the excerpt.',
    other:
      '{count} characters (aim for 70–160). Shown in search results and when the post is shared. Leave empty to use the excerpt.'
  } satisfies Msg,

  // Status pill
  statusDraft: 'Draft',
  statusScheduled: 'Scheduled',
  statusPublished: 'Published',

  // Our blocks (titles follow the language active at startup)
  breakTitle: 'Banner position',
  breakDescription: 'Where the article is split around the layout’s banner.',
  breakNote: 'The layout’s banner sits here; the article continues below it.',
  columnsTitle: 'Text columns',
  columnsDescription: 'Paragraphs that flow across 2 or 3 columns, like a newspaper.',
  columnsPlaceholder: 'Text that flows across columns…',
  columnsPanel: 'Columns',
  columnsCount: 'Number of columns',
  columnsOption: { one: '{count} column', other: '{count} columns' } satisfies Msg,
  columnsHelp: 'On phones, the text becomes a single column.',
  codeTitle: 'Code',
  codeDescription: 'Code with syntax highlighting, line numbers and a copy button.',
  codePlaceholder: 'Write or paste code…',
  codePanel: 'Code',
  codeLanguage: 'Language',
  codePlainText: 'Plain text',
  codeTheme: 'Color theme',
  codeThemeDark: 'Dark',
  codeThemeLight: 'Light',
  codeFileName: 'File name',
  codeFileNameHelp: 'Shown above the code, e.g. app.js. Leave empty for none.',
  codeLineNumbers: 'Line numbers',
  codeHighlight: 'Highlight lines',
  codeHighlightHelp: 'Line numbers to mark, e.g. 2, 4-6.',
  codeCopy: 'Copy button',
  codeCopyHelp: 'Readers can copy the code with one click.',
  gistTitle: 'Gist',
  gistDescription:
    'A file from a GitHub Gist, shown as highlighted code. The page doesn’t load GitHub.',
  gistInstructions: 'Paste the link to a gist. To keep to one version, use the link of a revision.',
  gistUrl: 'Gist link',
  gistEmbed: 'Embed',
  gistPanel: 'Gist',
  gistFile: 'File',
  gistUpdate: 'Update from GitHub',
  gistLatestHelp: 'The post keeps the copy fetched here. Update to get the gist’s latest version.',
  gistPinnedHelp: 'The link names a revision, so updating keeps to that version.',
  gistEmpty: 'This gist has no files.',
  videoTitle: 'Video',
  videoDescription:
    'A YouTube or Vimeo video. The page loads nothing from either site until the reader presses play.',
  videoInstructions:
    'Paste a YouTube or Vimeo link. The poster is saved in your site, and the video plays from youtube-nocookie.com.',
  videoUrl: 'Video link',
  videoEmbed: 'Embed',
  videoReplace: 'Replace video',
  videoPanel: 'Video',
  videoPosterTitle: 'Title on the poster',
  videoPosterTitleHelp: 'Also the player’s name for screen readers. Leave empty to show none.',
  videoRatio: 'Shape',
  videoStart: 'Start at',
  videoStartHelp: 'Seconds or minutes:seconds, e.g. 1:30.',
  videoStartInvalid: 'Write the start time as seconds or minutes:seconds, e.g. 1:30.',
  videoRefresh: 'Get the poster from {site} again',
  videoPrivacyHelp:
    'Readers who haven’t allowed embedded content are asked before the video plays.',
  videoCaption: 'Add a caption',
  formTitle: 'Form',
  formDescription: 'A form from your CraftForms account: contact, booking or order.',
  formInstructions: 'Choose one of your CraftForms forms. It loads only on this project’s website.',
  formPanel: 'Form',
  formLabel: 'CraftForms form',
  formChoose: 'Choose a form…',
  formNoAccount: 'Choose a CraftForms account for this project in Forms first.',
  formNoWebsite: 'Choose the website for forms in Forms first.',
  categoryLabel: 'Category',
  categoryHint:
    'One per post, shown where your layout has a category badge. Each gets a page listing its posts.',
  categoryHintExample: 'Its page: {path}',
  authorLabel: 'Author',
  authorHint: 'Leave empty to keep the name already in your layout.'
} satisfies Record<string, Msg>
