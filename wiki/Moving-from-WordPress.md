# Moving from WordPress

CraftPages can bring a WordPress site over as a static site you edit and publish without a
server. Your pages keep the design they have now. Posts become the CraftPages blog, and custom
post types (recipes, projects, team members…) become [[Collections]] with their fields.

It takes two steps: export the site with the **CraftPages Export** plugin, then open the zip
in CraftPages. Nothing on the WordPress site changes.

## 1. Export the site from WordPress

**CraftPages Export** is a free plugin (GPL). It needs WordPress 6.6 or newer and PHP 7.4 or
newer.

1. Download [craftpages-export.zip](https://craftpages.app/download/craftpages-export.zip). The import screen in CraftPages has the same
   link. Each plugin version is also on the
   [releases page](https://github.com/moomoo-agency/craftpages/releases) as
   "CraftPages Export x.y.z".
2. In WordPress, go to **Plugins → Add New → Upload Plugin**, choose the zip and activate it.
3. Go to **Tools → Export to CraftPages** and choose **Export the site**. Keep the page open
   until the export is done.
4. Choose **Download the zip**.

The plugin saves every page as a logged-out visitor sees it, with the images, styles, scripts
and fonts the pages use. It also writes a content file: post types, taxonomies, field
definitions (ACF, Meta Box, Pods and registered meta), entries with their values, menus and
the active plugins.

The screen also shows **What needs a server**: features that can't work on a static site as
they are, such as open comments. CraftPages lists them again after the import.

On a server with WP-CLI you can export from the command line instead:

```
wp craftpages export --zip=site.zip
```

The export job is kept in `wp-content/uploads/craftpages-export/` and removed after a day. You
can deactivate and delete the plugin once you have the zip.

## 2. Open the zip in CraftPages

1. Open the projects list (the project name at the top of the sidebar, or ⌘O / Ctrl+O).
2. Choose the arrow next to **Add project…**, then **Import from WordPress…**.
3. Choose **Open the export zip…** and pick the zip.
4. Check the **folder name** (made from the site's address; change it to anything short) and
   the **location**. The site goes in a new folder there.
5. Choose **Import**.

A progress bar shows each step: copying the pages and files, cleaning up the WordPress code,
making the blog, making the collections, checking what needs a server. A small site takes a
few seconds; a site of 400 pages takes about a minute.

## What the import does

- **Pages.** Every page keeps its HTML as WordPress made it, so it looks the same. Links that
  pointed at the old address (`https://example.com/about/`) become site paths (`/about/`), also
  inside inline scripts. WordPress leftovers that don't work without a server are removed:
  the feed and REST API links, the emoji script, `?ver=` on the site's own files.
- **Posts → blog.** Posts become blog posts in the site's own post layout, at the address
  they had (the blog page's path, such as `/journal/`). Drafts come over as drafts; private and
  password-protected posts are left out. A post that used shortcodes or dynamic blocks keeps
  the HTML WordPress made for it; the report lists those posts to check.
- **Custom post types → collections.** Each public post type becomes a collection, with a
  field for each custom field. The fields shown on the archive's cards are linked to the list,
  so the list is written from the entries. Repeaters become lists, galleries and image fields
  point at the images, links to other entries become links.
  - When every entry's page follows one pattern (`/recipes/{slug}/`) and the content is mostly
    in the fields, the entries get **entry pages** made from one of them as the design.
  - When an entry's page is built with blocks or a page builder (most of the page isn't in the
    fields), the entry pages stay as WordPress made them, and you edit them as pages.
- **Taxonomy and archive pages** (categories, tags, a cuisine…) stay as pages.

## The report

When the import ends, a report shows what came over and what is left to do.

- **What came over:** the blog (posts, drafts, their address) and each collection (entries,
  entry pages, the fields on the list and the other fields). Buttons open Blog and Collections.
- **Finish the setup:** the parts that worked through the WordPress server, each with a
  button to the static replacement:
  - **Site search**: the theme's search box searched WordPress. Turn on **Site search** (sidebar →
    Site search): it works without a server.
  - **Forms**: one item per form (a newsletter popup on every page counts once). Connect them
    with [[Forms]]. A form inside a shared part, such as a footer or a popup, is placed once,
    and every page with that part gets it.
  - **Images on other sites**: files the pages still load from another WordPress site (often
    the live site). Download them into the site folder: see below.
  - **Scripts that call WordPress** (admin-ajax or the REST API), **login links** and
    **shop** parts (WooCommerce): these can't work on a static site. Check the pages listed.
    Selling from a static site isn't supported yet.

Every step is also added to **Tasks** (sidebar → Content → Tasks), with the same buttons. Tick
them off as you go. **See the import report** in Tasks opens the report again later.

## Files still on another site

If pages load images or videos from another address (the live site, a CDN, an old domain),
**Media** shows a card with one row per host. **Download** saves the files into the site
folder, 25 at a time, and keeps their paths (`wp-content/uploads/…`). You can stop and resume.
When a run ends, the pages, drafts and collections point at the saved copies.

## After the import

- Look through the pages in **Pages**. The site works like any other CraftPages site: edit
  text and images on the page, [[Writing a blog|write posts]], edit [[Collections]].
- Check **Shared parts** (sidebar → Site): the header, footer and popups that repeat on every
  page. A change to one copy can go to every page.
- Publish: see [[Publishing]].

Once you've checked the static site, point your domain at the new host. Keep the WordPress
site until then.

## Large sites

The import is made for sites with hundreds of pages. A few things to know:

- Cloudflare accepts files up to 25 MiB. A larger file (a long PDF, a video) stops the
  publish with its name; host it elsewhere or make it smaller.
- The first visit to some screens on a large site reads every page (Tracking & consent,
  Site details); later visits are fast until the pages change.

## Not covered yet

- Shops (WooCommerce), member areas and logins: the report lists them; there is no static
  replacement yet.
- New comments. Existing comments are saved in the pages.
- Other static exports (Simply Static and similar): open their folder with **Add project…**
  as a plain site; posts and collections aren't made from them.
