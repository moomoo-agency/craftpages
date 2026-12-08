# Collections

A **collection** is a set of entries with the same fields: team members, services, products,
prices, testimonials. You fill entries in like a form, and every list of them on your pages
is written from the entries in the page's own card design. Optionally every entry also gets a
page of its own.

Collections are kept in your site folder (`.sitecms/collections/`), like blog posts.

## Make a list a collection

1. Open the page with the list in the page editor.
2. Right-click one of its cards or items and choose **Make this list a collection**. The
   menu offers it when the element is in a run of same-shaped items (the same list the editor
   lets you reorder and duplicate).
3. Check the name and the fields. Fields are read from the items: text, text with
   formatting, images, links and bulleted lists. A part that is the same in every item (a
   "Read more" label, an icon) is not a field: it stays part of the card. Fields are named
   after the page where they can be: a `<dt>Fee</dt>` label names its value "Fee", the
   heading above a list names the list.
   Ids and anchors made from the title (`id="pricing"`, `href="#pricing"`), position numbers
   ("01, 02…") and `loading="lazy"` on all but the first image aren't fields: they follow each
   entry by themselves.
4. **Make collection**. Every item becomes an entry, and Collections opens.

### Show a collection in another list

The same entries often show in several places: the services on the Services page and, shorter,
on the home page. Right-click the second list, choose **Make this list a collection**, then
**Shows a collection you have** and pick the collection. Its items are matched to entries by
title (else by order), and each part of the card is matched to a field. For each part you can
pick another field, **A new field** (filled from this list's items, for a text the second
list says in its own words), or **Nothing: stays as designed**. A list with fewer items than
there are entries keeps showing that many.

On the page, the list is no longer edited in place: hovering shows a dashed outline, and a
right-click offers **Edit "…" in Collections**. The rest of the page is edited as before.

## Entries

In **Collections**, open a collection:

- **Add entry**, or click an entry to change it. Images come from the site's images (or an
  upload); give each one an alt text.
- **Duplicate** copies an entry as a draft. Drafts stay off the site until published.
- ↑ ↓ change the order, which the lists use unless they sort by a field.

Field types: **Text**, **Text with formatting** (inline HTML: bold, italic, links), **Number**,
**Date**, **Image**, **Link**, **List** (one item per line) and **Long text**: paragraphs split
by a blank line, `##` and `###` headings, `-` list items, `>` quotes, and `**bold**`,
`*italic*` and `[a link](https://…)` inside. Long text is for an entry page's story; it
replaces everything in the element it's placed on.

If the entries changed while you were editing (an AI or another window saved them), the save
is refused with a note and the entries are shown again; save once more to add your change on
top.

Each save rewrites the lists (and entry pages) straight away, as one change you can undo in
**Publish → Versions**. A page with unsaved edits is left alone until you save it; then save
the collection again.

## Settings

- **Names each entry**: the field used as the title of entry pages and for their addresses.
- **Fields**: rename them, or make a text field a number or a date (so it sorts as one).
  **Add field** adds one that isn't in the cards (a case study's story, a phone number for
  entry pages): it starts empty in every entry.
- **Where it shows**: for each list, the order (as in Entries, or by a field), how many to
  show at most (the home page's top three), and an optional filter (only entries whose field
  equals a value, for a category page). **Stop showing here** turns a list back into plain
  cards (when the collection shows in more than one list).
- **A single value**: the page editor's right-click **Show a value from a collection…** binds
  one element (a price in a sentence, a name in a quote) to one entry's field. It is listed
  here, with **Remove**.

## Where entries come from

Entries are entered in CraftPages, or read from a **CSV or JSON file in the site folder**: a
spreadsheet export, or a file another tool writes. Columns are matched to fields by key or by
name; `slug`, `status` and `<field> alt` columns are understood. While a file is the source,
entries are read-only in the app (and for an AI): change the file, then **Read the file
again**. The file is added to **Never upload**, so it isn't published. **Save to file**
writes the current entries as CSV or JSON and switches to reading them from there.

## For search engines

**The entries are** says what they are, as schema.org structured data (JSON-LD): People,
Services, Products, Work and case studies, Articles, Events, Testimonials, or Questions and
answers (an FAQ). The kind is guessed from the collection's name, and each property is matched
to a field (change any of them in the table).

- Every page that lists the entries gets an `ItemList` of them (one per collection: the
  fullest list on the page).
- Entry pages get a `WebPage` whose `mainEntity` is the entry.
- A price like "from €48,000" becomes an `Offer` with a minimum price and its currency.
- With **Site details** describing the business (a structured data type, a name, and the
  Base URL), entries point at it: services name it as `provider`, people `worksFor` it, case
  studies and articles have it as `publisher`, testimonials review it. Saving Site details
  brings them up to date.

## Entry pages

Turn on **Give every entry its own page**, then:

1. Choose the **Design page**: a page of your site that shows one entry (a sample team
   member). It becomes the design and comes off the published site; you can turn it back on
   in Pages.
2. Set the **Address**, with `{slug}` for each entry's address name: `/team/{slug}/`.
3. **Point at where fields go**: click, for each field, the element that shows it on the
   design page. Skip a field to leave it off entry pages.
4. Optionally make the cards' link open the entry page (**Card links open the entry page**).
   Other links in the card that went to the same place ("Read the case study") follow it.

A count-up number on the design (`data-count="11"`, a common template script) counts to each
entry's own figure.

Entry pages get their own title, description, social tags and canonical address. When you
change an entry's address name or delete an entry, the old address redirects (301) to the
new page or to the list, in a managed block of `_redirects` (and `.htaccess` when you publish
to a web host). The sitemap and site search include entry pages.

## In several languages

On a site with more than one language ([Sites in several languages](Sites-in-several-languages)),
a collection's entries are translated once each, and every page in that language shows the
translation. The language of the collection is the one of the page its first list is on.

- **Entries → the language switch** lists each entry's state in that language: **Not
  translated**, **Partly translated**, **Original changed** (the original was edited after it
  was translated) or **Translated**. Until an entry is translated, pages in that language show
  the original.
- **Translate** shows the original above each field. A field left empty shows the original;
  an image keeps the same picture with its own alt text, or **Another image for…**. When the
  original changed, the form shows what it was; **Mark as up to date** clears that without
  changing the translation.
- **Text of the cards**: words that are part of the card design rather than of an entry
  ("What you get", "Read more") are translated once per page.
- **Settings → Fields → Translated**: which fields are translated. Text is, links, numbers and
  dates aren't; turn it off for names, or on for a link that goes somewhere else per language.
  A value without letters ("2025", "96%") never counts as untranslated.
- **Entry pages** in another language exist for entries with something translated, at the
  address pattern moved into the language's folder (`/nl/work/{slug}/`; change it in Settings
  → Entry pages). **Page address in…** gives an entry its own address name there. They have
  the language's header, footer and menu, `lang`, `og:locale`, `inLanguage` and `hreflang`
  links to each other, and they are in the sitemap. The design's own text ("Back to all
  work") stays in the original until you **Make a … copy to translate**: a copy of the design
  in the language's folder, never published, that you translate and then **Update the entry
  pages**.
- Links in a translated list go to the same-language page and entry page when there is one.
  Filters and ordering use the original values.
- When a language's page already had hand-translated cards before it became part of the
  collection, CraftPages reads them in as translations the first time.
- **A CSV or JSON file** holds translations next to the originals: `title.nl`, `slug.nl`,
  `image alt.nl` (also `title:nl`, `Title (nl)`, `title [nl]`). **Save to file** writes those
  columns.

## With an AI

An AI connected to CraftPages can read collections (`list_collections`, `get_entries`) and
add or change entries (`update_entries`). Both take a `language`: the AI then reads each
entry's original, its translation and what is missing or changed, and writes translations and
the cards' own text. Its changes come as a proposal showing the pages
they change; the entries are saved when you accept it, and reverting the proposal puts them
back.

## Deleting a collection

**Settings → Delete collection**. The lists keep the cards they show now and become plain
lists again; entry pages are removed and their addresses redirect to the list.
