# Sites in several languages

Each language lives in its own folder, with real HTML pages: `/about/` in English,
`/it/about/` in Italian, `/de/about/` in German. Whatever is at the root of the site is the
**default language**, and its addresses never move. It doesn't have to be English: a site can
be Italian at the root and keep English in `/en/`.

What makes it work is in the pages themselves, so it keeps working without CraftPages:

- `<html lang="it">` on every page;
- `<link rel="alternate" hreflang="…">` links between the versions of a page, plus
  `x-default`. Search engines use them to show each visitor the right language, and
  CraftPages uses them to know which pages translate each other. Translated addresses
  (`/it/chi-siamo/` for `/about/`) work too.

## Add a language

Open **Project settings → Languages**.

1. **Add a language…**, pick it and press **Add**. The first row is the default language
   (the root); the new one gets a folder, e.g. `it/`. You can rename the language or change
   its folder before you save.
2. **Save.** The pages now say their language, and the links between translations are added.
3. **Copy to Italiano…** copies pages into the new folder, with the language set, the links
   between them added and their own links pointing at pages in the same language where there
   are some. Each copy is marked **Needs translation**. Untick pages you don't want yet.

The copy is one save: **Versions** can take it back.

If the site already has language folders (made by hand or by an AI), CraftPages detects them
and offers **Manage these languages**: nothing has to be converted.

## Translate

**Pages → Translations** lists every page with its version in each language:
**Original**, **Needs translation**, **Translated** or **Outdated**. Click a status to open
that version, or **Create** to copy a page that doesn't have one yet.

In the page editor, the bar above the page shows the versions (**EN**, **IT**, **+ DE** for one
that doesn't exist yet) and where this one stands:

- Click text and type the translation, as with any edit. Click something already translated and
  the bar shows the original text next to it.
- Shared parts (header, footer, menu) are shared per language: translate the Italian menu once
  and choose **All N pages** to put it on every Italian page. The English pages keep theirs.
- When you're done, **Mark as translated**.

When the original page changes later, its translations become **Outdated** ("The English page
changed since this one was translated"). Update the translation, then **Mark as up to date**.

## The site's address

Search engines want full addresses in the links between translations. Fill in **Base URL** in
**Project settings → Site**; Languages then offers **Update pages** to rewrite the links.

## Language switcher

**Project settings → Languages → Add to the site…** puts a language switcher on your pages.
Each link goes to the same page in that language.

1. **Where:** click where it goes in your header or menu, then choose before, after or inside.
   Click the menu itself and it goes after the menu's links; click a single link and it goes
   next to it. Add it to every page with that part, in every language, or to this page only.
2. **Look:**
   - **Layout:** all languages in a row, or a **dropdown** that shows only the current
     language and opens a list of the others.
   - **Show:** text, flag, or flag and text, with your own labels (EN, IT… by default).
   - **Look like the menu:** off, the switcher's links are plain text whatever your menu's CSS
     does to links. On, they get the class of your menu's links and keep its styles.
   - **Languages this page isn't translated into:** leave them out (the default), or link to
     that language's home page. A page with no translation at all shows no switcher until one
     is added. The app lists those pages after placing the switcher, and Translations marks
     them **Switcher hidden**.

The switcher is plain HTML with its styles inline, and the flags are small files in
`assets/craftpages-flags/`. Inside a menu's `<nav>` it's a `<div role="group">`, and inside a
`<ul>` it gets its own `<li>`. The dropdown works without JavaScript. Its style and the few
lines of script that close it on a click elsewhere or Escape are files in your site
(`assets/craftpages-languages.css` and `.js`), so a strict Content Security Policy
(`script-src 'self'`) doesn't block them. These CSS variables change its look without
`!important`:

| Variable | What it sets | Default |
|---|---|---|
| `--craftpages-languages-bg`, `--craftpages-languages-fg` | The dropdown list's background and text | white, dark grey |
| `--craftpages-languages-border`, `--craftpages-languages-radius`, `--craftpages-languages-shadow` | The dropdown list's border, corners and shadow | none, 8px, a soft shadow |
| `--craftpages-languages-pad` | Padding of the dropdown's button | 0 |
| `--craftpages-languages-weight` | Weight of the current language | inherit (row: 600) |

It updates itself when you add a page or a language. **Change look…** restyles every switcher;
**Remove** takes them all off.

## og:locale

Pages with Open Graph tags get `og:locale` for their language (`it_IT`, `en_US`…) and
`og:locale:alternate` for their other versions, when you copy a page or press **Update
pages**. The locale comes from the **og:locale** column in Languages if you set one (`en_GB`),
else from what the page already says if it's for that language, else the usual one for the
language.

## Games and apps

A browser game or app saved as an HTML file isn't a page to translate. Mark it **Not a page**
in Pages (files that look like one are labelled), or list patterns such as `games/*/play/**`
in Project settings → Publishing → **Not pages**. It's still published, but languages, the
switcher, the SEO check, the sitemap and search leave it alone.

## Collections

Services, team members, case studies and other [Collections](Collections) are translated
entry by entry, in **Collections → the language switch**: each entry once, shown on every page
in that language, with entry pages per language. See [Collections: In several
languages](Collections#in-several-languages).

## Blog and search

With languages set up, each language with posts gets its own blog in its folder (lists, tags,
feed, dates in that language). In the post editor, pick a post's language, or open its version
in another one. Site search keeps one index per language, so visitors search the pages in the
language they're reading.

## Remove a language

Remove its row in **Languages** and save. Its pages stay where they are, untouched, and
CraftPages says they're in the folder of a language the site doesn't list. The links from
other pages to them are removed on **Update pages**. Add the language again to manage them,
or delete the folder.

**Stop managing languages** forgets the list; no page is changed.
