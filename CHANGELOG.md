# Changelog

## 1.8.2 (2026-12-23)

- **The search button comes back on blogs that lost it everywhere.** 1.8.1 gave posts and entries
  the search script again, but not the button when the home page was the only page still having it.

## 1.8.1 (2026-12-23)

- **Import from WordPress: the wrong date under posts.** On themes that show no date in the post
  itself (Twenty Twenty-Five), the first card in "More posts" showed the date of the open post.
  The post's date, picture, title, tags, category and author are now never taken from a list of
  other posts. A site imported with 1.8.0 keeps the wrong date until it is imported again, or
  until the date's place is changed in the blog layout.
- **Import from WordPress: numbered lists stay numbered** in the text of collection entries. They
  came over as bullets.
- **Import from WordPress: buttons on post pages keep the theme's look.** The app's own button
  style covered it, also in the header.
- **The sidebar scrolls when the window is short.** With the "Version … is out" card open, some
  sections could not be reached. The update, sync, settings and Publish now always stay in view.
- **A new site address reaches every page the app makes.** After a change of the base URL in
  Project settings (or of the website in Forms), collection entry pages, blog posts and lists,
  the feed and the sitemap kept the old address in `canonical`, `og:url` and structured data
  until each was saved again.
- **Blog posts and collection entry pages keep the site search.** The search button and script were
  not on the page designs, so a post or entry lost both when it was written again. The designs
  now have them. Pages that lost them get them back at the next save of a post or entry.
- **Sync says what access it gives.** Project settings → Sync and the wiki explain that sync has
  no roles, and what a shared Cloudflare token or FTP login opens.
- Adding a form no longer says "also placed on 0 more pages" when the form went only on the page you chose.

## 1.8.0 (2026-12-21)

- **Import from WordPress.** **Add project ▾ → Import from WordPress…** opens the zip from the
  new **CraftPages Export** plugin (WordPress 6.6+, Tools → Export to CraftPages, or
  `wp craftpages export`; released on GitHub as `craftpages-export-v*`; the import screen links
  to craftpages.app/download/craftpages-export.zip). The site goes into a new folder
  (name and location asked first), with a progress bar for each step.
  - Every page keeps the HTML WordPress made. Links to the old address (also escaped ones in
    inline JSON) become site paths; feed and REST API links, the emoji script and `?ver=` on
    the site's own files are removed.
  - Posts become blog posts at their old address in the theme's post layout; drafts stay
    drafts; private and protected posts are left out. Posts with shortcodes or dynamic blocks
    keep WordPress's HTML and are listed to check.
  - Public custom post types become collections with their custom fields (ACF, Meta Box,
    Pods, registered meta): repeaters as lists, image IDs as images, entry IDs as links. The
    archive's cards are linked to the collection. Entry pages when the addresses follow one
    pattern and the content is in the fields; block-built entry pages stay pages.
  - A report: what came over (blog, collections with their fields), and what worked through
    the server, with buttons: Site search for the search box, Forms (one item per form, named
    by its popup or heading), images on other sites. Shops, login links and scripts calling
    admin-ajax or the REST API are listed. Kept in `.sitecms/wordpress/report.json`.
- **Tasks:** a to-do list per project (sidebar → Content → Tasks, `.sitecms/tasks.json`).
  Imports add their steps, with a button to where each is done.
- **Files still on other sites** (Media): one row per host; download in batches of 25 with
  stop and resume; pages, drafts and collections then point at the saved copies.
- **A form placed in a shared part** (a footer, a popup) goes to every page with the same
  element, in one save; pages with another version or unsaved edits are listed.
- **Back arrow** returns to the previous screen everywhere (also ⌘[ / Ctrl+[); the sidebar
  starts a new trail.
- **Shared parts:** variant page lists fold, show titles and addresses, and can be searched.
- **Large sites (hundreds of pages):** Tracking & consent, Favicon, Site details, the
  language switcher and Site search read pages a few at a time instead of all at once (they
  ran out of memory). Posts, blog layout candidates, Site details, shared parts and publish
  hashes are cached in `.sitecms/cache/`; Tracking, Consent and Favicon keep their last
  result until a file or setting changes. Shared-part saves on 400 pages: 63 s / 3.7 GB →
  25 s / 1.2 GB. The file watcher waits for the app's own writes and downloads.
- **Info notices fold:** "Got it" folds an explanation to one line (remembered), "More"
  opens it. Notices about the current state stay open.
- **"Needs setup"** only where a feature can't work without it; optional sections (base URL,
  deploy connections) no longer show it; required fields carry a "required" mark.

## 1.7.0 (2026-12-08)

- **Collections: lists you fill in like a form.** Right-click a card in a repeating list
  (team members, services, prices) and choose **Make this list a collection**. Its fields are
  read from the items (text, text with formatting, images, links; what is the same in every
  item stays part of the card), and every item becomes an entry. From then on the list is
  written from the entries in the page's own card design, and everything else on the page
  stays byte for byte.
  - **Collections** in the sidebar: add, edit, duplicate, reorder and delete entries; draft
    entries stay off the site. Rename fields, and make a text field a number or a date.
  - Per list: order by a field, show at most N, and only entries whose field has a value.
  - **Entry pages**: one page per published entry, made from a page of your site used as
    the design (point at where each field goes). Pick the address (`/team/{slug}/`); the
    cards' link can open the entry's page. A changed address or a removed entry leaves a 301
    (in `_redirects`, and `.htaccess` for web hosts). The design page comes off the
    published site. The sitemap and site search follow.
  - For the AI: `list_collections`, `get_entries` and `update_entries`. Entry changes come
    as a proposal with the pages they change; the entries are saved when you accept it.
  - **One collection, several lists.** "Make this list a collection" can show a collection
    you have instead: the services on the home page in a shorter card, the case studies in a
    slider. Items are matched to entries by title, parts to fields; a part can become a new
    field (filled from that list) or stay as designed. A shorter list keeps its length.
  - Cards follow each entry in more than text: ids and anchors made from the title
    (`#pricing`), "01, 02…" numbers and lazy loading after the first image. Bulleted lists
    become **List** fields; `<dt>`/`<dd>` pairs and the heading above a list name their fields;
    a link with no address is unwrapped (or, standing alone, removed).
  - **Add field** in Settings, and a **Long text** type for an entry page's story
    (paragraphs, `##` headings, `-` lists, `>` quotes, `**bold**`, links).
  - **For search engines**: a collection says what its entries are (people, services,
    products, case studies, articles, events, testimonials, FAQ) and which field is which
    property. Lists get an `ItemList`, entry pages a `WebPage` with the entry as its main
    entity; "from €48,000" becomes an offer with a minimum price. With Site details describing
    the business, entries point at it (provider, worksFor, publisher, itemReviewed).
  - **Entries from a CSV or JSON file** in the site folder (read-only in the app; **Read the
    file again**), kept off the published site. **Save to file** exports them.
  - **A single value anywhere**: right-click a price or a name in running text, **Show a value
    from a collection…**, and it follows that entry's field.
  - A count-up number on an entry page's design (`data-count`) counts to the entry's figure.
  - **In several languages.** On a site with languages, each entry is translated once (the
    original shown above each field) and every page in that language shows it; untranslated
    entries show the original. States per entry (not translated, partly, original changed,
    translated), the cards' own words ("What you get") per page, a **Translated** switch per
    field, entry pages per language with their own address and `hreflang`, a translatable copy
    of the entry page design, links that stay in the language, translations in CSV/JSON
    columns (`title.nl`) and for the AI (`language` on `get_entries` and `update_entries`).
    Hand-translated cards already on a page are read in. Copying pages to a language updates
    the collections on them.
  - Saving entries over changes made meanwhile (by an AI or another window) is refused and the
    entries are shown again, instead of the other changes being undone.
- **Blog:** a left-out part of the post layout can be **taken out completely** (an info box
  inside the article) instead of emptied. Moving the post list (`/blog/` to `/insights/`)
  redirects the old address and feed, and offers to point links at the new one. Posts name the
  business from Site details as their publisher; saving Site details updates them.
- **Site details:** postcodes such as `3011 AB`, `SW1A 1AA` and `K1A 0B1` are read whole
  from the page's address.

## 1.6.0 (2026-12-04)

- **Right-click in the page editor.** Right-click any part of a page for what can go
  there: **Add a form here…**, **Add a video here…**, **Make this form work…** on a page's
  own form, and the settings of a form or video already there. Choose above, below, inside
  or instead of it; no separate pick-a-spot step.
- **A form anywhere, signed up on the way.** Add a form picks a new contact form, a
  newsletter signup, or one of your CraftForms forms. Without an account, the browser opens to
  create a free one; without a forms site yet, CraftPages makes the free one for you; and while
  the email waits to be confirmed, it carries on by itself once it is. When the plan has no
  room for another form, your existing forms are offered instead. "Edit the form in
  CraftForms" opens that form, signed in.
- **Make a page's own form work, in one click.** A template's contact form that sends
  nowhere (or only opens the visitor's mail app) is offered at the bottom of the page editor:
  **make it work**. CraftForms builds the same form from the page's fields (labels, required
  fields, choices, consent box, button text), and it replaces the page's form as one undoable
  change. Signing in or creating a free CraftForms account happens on the way when needed.
  Needs craftforms.app's new form-building endpoint; with an older server it offers your
  existing forms instead.
- **Videos from YouTube and Vimeo, light and privacy-friendly.** The page shows a poster saved
  in your site and a play button, and loads nothing from YouTube or Vimeo until a visitor
  presses play (then from youtube-nocookie.com; Vimeo with do-not-track). Visitors who haven't
  allowed embedded content are asked first, in the video's own frame: Play video, Always allow
  videos, or Watch on YouTube. It works with the cookie banner, and without JavaScript the
  poster is a link to the video.
  - Blog posts: a new **Video** block. Paste a link; set the title on the poster, the shape
    (Shorts are tall), a start time and a caption. A link pasted on its own line becomes a
    Video block, and the Embed block's YouTube and Vimeo videos (which couldn't play) turn
    into one.
  - Pages: page editor → ⋯ → **Add video…**, then click where it goes, as with forms
    ("Instead of it" replaces an old embed or an empty box). The **Videos** panel (the footer
    link "N videos on this page") changes or removes a video.
  - Tracking & consent → **Videos**: **Switch to light player** turns the site's YouTube and
    Vimeo iframes into light players, and **Ask before playing a video** sets what a click
    does when the cookie banner is off.
  - A `<div data-craftpages-video="…">` written by hand or by your AI client gets its poster
    when you save or publish. AI clients get a guide for it.
- Publishing with **Let browsers keep styles, fonts and images for a year** (Project settings →
  Speed): scripts get `?v=…` in their address, which changes whenever the script does. A
  changed script used to reach returning visitors up to an hour after the page that needs
  it; now both arrive together. The script files keep their names and paths, and the folder
  stays as written. Sites with this setting on show something to publish once.
- **Publish to Neocities.** App settings → Deploy connections → **Add Neocities…**: paste the
  site's API key (Neocities → Settings → your site → API key). Publishing uploads only what
  changed and never deletes files CraftPages didn't upload. On free sites, files Neocities
  doesn't take (video, `.htaccess`) are skipped and named; `404.html` also goes up as
  Neocities' `not_found.html`. See the wiki: Publishing to a web host → Neocities.
- **Publish to statichost.eu.** App settings → Deploy connections → **Add statichost.eu…**: the
  site name and an API token (builder.statichost.eu → Account). Each publish sends the whole
  site as one zip, the way statichost.eu's own tool does; `_redirects` and `_headers` go
  along. See the wiki: Publishing to a web host → statichost.eu.
- Tracking & consent: the sections have room between them again, and the list of what your
  pages load no longer runs into the box under it.
- **Site details.** Project settings → **Site details**: your business's name, phone, email,
  address, opening hours and social profiles, kept in one place. **Use these** fills the
  form from what your site already shows (`tel:` and `mailto:` links, profile links,
  `og:site_name`, `<address>`). CraftPages then finds where your pages show each value, and
  **Mark** keeps those places up to date. Change the phone number once, and every page that
  shows it is rewritten, in shared parts and single pages alike: the text (even inside a
  sentence or "© 2026 …"), the `tel:` and `mailto:` links, and links to your profiles. The
  hours are written in each page's language, or as your pages already write them. You can
  also pick a type (LocalBusiness, Restaurant, Store…) to write the home page's structured
  data from these details. Every change can be undone.
- **Responsive images** (Project settings → Speed). Each JPEG, PNG or WebP on your pages also
  goes up in smaller widths (480 to 2400 px) and as AVIF and WebP. The page offers them with
  `srcset` and a `<picture>`, so phones download an image the size of their screen in the
  smallest format they read. Your files stay as they are: the copies are made at publish,
  kept between publishes (only new or changed images are encoded), and cached by browsers for
  a year. Images keep the size they're shown at. If your CSS picks images by their parent
  (`.card > img`), the images get smaller sizes only, so those rules still match.
- **Custom domains for Workers.** Project settings → Publishing → **Custom domains** (one
  per line, e.g. `example.com` and `www.example.com`): attached to the Worker on every publish.
  When a domain still has old DNS records pointing at a former host, the Publish screen lists
  them and replaces them only when you confirm. After publishing, each domain is fetched, and
  an answer like 525 is reported instead of a plain "Deployed". The API token needs Zone ·
  Zone · Read, Zone · DNS · Edit and Zone · Workers Routes · Edit for the domain.
- **Games and apps aren't pages.** HTML files that are browser games, apps or embeds can be
  marked **Not a page** (Pages, or Project settings → Publishing → Not pages, with patterns
  like `games/*/play/**`). They're still published, but left out of languages, translations,
  the SEO check, the sitemap, search, shared parts and the language switcher. Files that look
  like one (mostly script or a canvas, hardly any text) are labelled, aren't ticked when
  copying pages into a language, and get no "Create" in Translations.
- Languages:
  - The **language switcher** no longer picks up the menu's link styles (borders, padding,
    fonts) and no longer forces bold. Or tick **Look like the menu** to give its links the
    menu's own class and styles. Inside a `<nav>` it's a `<div role="group">`, not a nav in a
    nav, and in a `<ul>` menu it gets its own `<li>`. Clicking a menu now puts it after the
    links, and clicking a link puts it next to that link, not inside it. Its dropdown style
    and script are now files in the site (`assets/craftpages-languages.css` and `.js`), so
    sites with a strict Content Security Policy run them too. CSS variables
    (`--craftpages-languages-weight`, `-pad`, `-border`, `-radius`, `-shadow`) adjust it.
  - **og:locale** is written for each language (it_IT, en_US…), with og:locale:alternate for
    the other versions, on pages that have Open Graph tags. The locale can be set per
    language (en_GB). The SEO check reports an og:locale that doesn't match the page's
    language.
  - After placing the switcher or copying pages, the app lists the pages where the switcher
    is hidden because they have no version in another language. Translations marks them too.
  - A translation made outside the app that is still mostly the original text now shows as
    **To translate**, not Translated.
- A new project in a folder named `public`, `dist`, `site` and the like is named after the
  site (its `og:site_name`, logo or page titles), not "public".

## 1.5.3 (2026-11-10)

- Forms → Insert in page: a new **Instead of it (replace)** position puts the CraftForms form
  in place of the picked element. It's chosen by itself when you click a `<form>`, so a
  template's own contact form (one that only went to a thank-you page) can be swapped for a
  working one in one step. The preview hides the old form while you choose, and the swap is
  one undoable change.

## 1.5.2 (2026-11-09)

- Sites published to a web host (FTP / SFTP) keep `.html` in the page addresses CraftPages
  writes: the sitemap, site search results, language links and translated copies
  (`/rooms.html`, not `/rooms`). Apache and nginx serve a page by its file name and often
  don't find `/rooms`, so those links could lead to a 404. The search index is rebuilt with the
  next publish, and so is the sitemap when it's kept automatically (otherwise SEO → Rebuild
  sitemap). Sites on Cloudflare keep the shorter addresses.
- SEO → Redirects: **Add redirect** shows the new row. In 1.5.0 and 1.5.1 it went to a page of
  the list that doesn't exist, so the row was added but couldn't be seen or filled in.

## 1.5.1 (2026-11-09)

- Cookie consent: the banner opens with Reject / Choose / Accept only. In 1.5.0 the category
  checkboxes were already open (the banner's own styles overrode `hidden`), and the small
  reopen button showed while the banner was up. Sites get the fixed banner script with the
  next publish.

## 1.5.0 (2026-11-06)

- Tracking & consent (Site → Tracking & consent), with no outside service and no fee:
  - **Cookie consent:** CraftPages finds the analytics, ads pixels and embeds on every page
    (about 45 tools recognised) and holds each one in place until the visitor agrees. The
    banner has Reject / Choose / Accept side by side, remembers the choice for 12 months,
    sends Google Consent Mode v2 signals, and comes with text in six languages (yours can
    replace it). Embeds show an Allow button until allowed. Turning consent off puts every
    tag back exactly as it was.
  - **Analytics & tracking:** pick a service and paste its ID, and the tag goes on every
    page and on pages added later: Google Analytics 4, Tag Manager, Meta Pixel, Microsoft
    Clarity, LinkedIn, TikTok, Plausible, Umami, Cloudflare Web Analytics, or any snippet
    you paste.
    - With consent on, tags are written already waiting, so they never run before the
      visitor agrees.
    - Without consent, adding one says when the EU and UK need it, and offers to turn
      consent on.
    - Single pages (a thank-you page) can be left out.
- SEO gets three new tools:
  - **Site icon:** one image becomes favicon.ico, the SVG, the Apple touch icon and the
    Android icons with a manifest, and every page gets the tags.
  - **404 page:** made from one of your pages, so it has your header and footer.
  - **Redirects:** written to `_redirects` for Cloudflare, or `.htaccess` for a web host.
  - The site check can also check links to other sites, on request.
- Sync between computers is no longer beta:
  - **Publish never overwrites:** publishing syncs first, so the other computers' work
    comes into the folder before the site goes up. Another computer's publish no longer
    shows as "published from somewhere else", and the success note says what came in.
  - **Edits on two computers are combined:** a page changed on two computers is merged
    line by line, so a new headline here and a changed paragraph there both stay. Only a
    line changed on both sides stops and asks, and even then everything else is merged.
    **Compare** shows what each choice would lose, then **Keep mine** or **Use theirs**.
  - **Named computers:** give each computer a name ("Rosa's laptop", "Office PC"). It's
    used in sync, "Also open on …" and Publish history.
  - **A safer sync folder:** on a web host it now defaults to `/craftpages-sync`, next to
    the site rather than in it. A sync folder inside the published folder is refused, and
    an existing one there gets a warning. Projects synced into the login folder before 1.5
    are still found.
  - **Publish history:** each publish shows what it put live since the previous publish.
- **A new look for the section pages** (Letterpress Proof): a section rail with state stamps
  (On, Off, Needs setup…), and long lists are paginated and searchable.
- **The header note clears:** "Saved … not online yet" goes away once the site is
  published.
- Publish to Pagehaus in a few clicks: Settings → Deploy connections → "Add Pagehaus…" fills
  in the server and port (SFTP, sftp.pagehaus.app, 2022); you add your site name and
  password. CraftPages checks the server against the keys Pagehaus publishes, even on the
  first connection. In Project settings → Deploy, the folder stays empty and the base URL is
  set to your `https://<site>.pagehaus.site/` address if the project has none.
- A wider window: CraftPages opens at 1430 × 860 (or the screen's size, if smaller) and
  remembers its size and position between launches.

## 1.4.3 (2026-10-29)

- Code mode: JavaScript files no longer load VS Code's TypeScript service (13 MB of the app,
  about 85 MB less on a Mac since 1.4.1: 395 MB to 310 MB). They keep their colours and
  Monaco's editing; autocomplete, hovers and error underlines go. ⌥⇧F (Format) still works on
  them, now through Prettier, keeping the file's own quote style.

## 1.4.2 (2026-10-29)

- Blog: images in a post show in the editor. The editor's page is the app itself, so a site
  path such as `/assets/blog/cover.jpg` pointed at the disk (or the dev server) and every
  image in a post appeared broken, uploads included. Those requests now go to the preview
  server, which serves the open site; the post keeps its site paths.
- A smaller app: about 75 MB less on a Mac (395 MB to 322 MB installed), 20 to 30 MB less
  elsewhere. Chromium's own translations are kept only for the app's languages (English,
  Italian, Ukrainian); each Mac app carries only its own CPU's image library; the WebAssembly
  image fallback and Gutenberg's unused in-browser image processing are left out.

## 1.4.1 (2026-10-29)

- Blog: a post made outside the editor (a hand-written draft, an import, an older Gutenberg)
  no longer opens with "This block contains unexpected or invalid content" on its blocks. Each
  such block is rebuilt from its attributes when the post opens, as WordPress's "Attempt Block
  Recovery" does. Unknown blocks and classic HTML stay as they are.
- Blog: images in a published post get their file's width and height and `loading="lazy"`
  where the tag has none, so the page doesn't jump while they load. The image block itself
  writes neither, and the saved post keeps the editor's markup.

## 1.4.0 (2026-10-26)

- **Speed** (Project settings): what publishing does to the copy it uploads; the folder's
  files stay as written. All off until switched on.
  - **Minify CSS and JavaScript** (csso with the structure kept, terser). A file that can't be
    minified goes up as it is.
  - **A year of browser caching for styles, fonts and images**: each one a page or stylesheet
    points at also goes up as `_v/<hash>/<path>`, an address that changes with the file, and
    pages and stylesheets point there (`_headers` on Cloudflare, `.htaccess` with mod_headers on
    a server). Originals stay where they were. Scripts keep their address, since some find their
    sibling files from it.
  - **Put stylesheets into the pages**, up to a gzipped budget per page, so the first paint
    doesn't wait for them. Their `url()`s are rebased onto each page.
  - **Fonts from other websites**: finds Google Fonts and Bunny Fonts stylesheets the site
    links and, on request, copies the fonts into `assets/fonts/` with a stylesheet declaring
    them, and links that instead (preconnect hints go too). One step, with Undo.
- Publish: lists every file that changes, not only pages: styles, scripts and images by path,
  marked new or removed. A change to the speed settings counts as something to publish.
- Publish and the sidebar's "ready to publish" follow changes to the site's files as they happen
  (the code editor, media, SEO, a sync, an undo, an editor outside the app), instead of only
  after saving or publishing.
- Change detection reuses a file's hash while its size and modification time stay the same.
- Publish keeps running when you leave the Publish screen, and coming back shows it running
  (also one the scheduler started) and then its result. Asking whether the live site came from
  elsewhere while this folder is publishing no longer warns about its own new version.
- "Ready to publish" no longer shows the count from before a publish that just finished.

## 1.3.1 (2026-10-23)

- Blog setup: pointing at a card's parts looks through a link stretched over the whole card
  (a title link's `::after`, or an empty link laid on top), so the image, excerpt, date and
  tags can be picked. On the card link step, clicking anywhere on the card still picks the link.

## 1.3.0 (2026-10-23)

- Language switcher: a **dropdown** layout. It shows the current language only (text, flag or
  both, as before) and opens a list of the others. Works without JavaScript; a few lines of
  script close it on a click elsewhere or Escape and open it towards the middle of the screen.
  It undoes the accordion styles some sites give every `<details>`.
- Language switcher: languages a page isn't translated into are **left out** by default,
  instead of linking to that language's home page (still available as an option). A page with
  no translation shows no switcher until one exists. Blog posts link only to their own
  translations, and each blog's list to the other languages' lists. Switchers placed before
  1.3.0 keep linking to home pages until their look is changed.
- Language switcher: default labels are the short code (EN, not EN-US), unless two languages
  share it.
- Language switcher: the look screen's button says "Apply to every switcher".

## 1.2.3 (2026-10-22)

- Previews: embedded YouTube and Vimeo videos show their thumbnail and a play button instead of
  a black box.

## 1.2.2 (2026-10-19)

- Blog: tags, categories and new post slugs in Cyrillic are transliterated (they used to
  collapse into /tag/post/).
- Blog: a post without a cover no longer shows the layout's sample image, on its page or its
  card.

## 1.2.1 (2026-10-18)

- Posts: pasted file:/// links become site paths on save.

## 1.1.5 (2026-10-09)

- Diagnostic log (App settings → Diagnostics), with passwords, tokens and passphrases redacted.
- Posts get their own meta description, falling back to the excerpt.
- Blog setup moves a layout page aside when the blog needs its address.
- Card link pointing takes every link that opens the post.
- Sync and publish fixes.

## 1.1.1 – 1.1.4 (2026-10-07 – 08)

- Mac builds signed with Developer ID and notarized (1.1.4 is the first signed release), with
  updates installed in the background on macOS too.
