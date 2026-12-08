# Writing a blog

CraftPages adds a blog to your site in its own design: posts and the post list are built
from pages you already have, so they look like the rest of the site. There are no themes and
no templates to write.

## Set it up once

Open **Blog** in the sidebar.

1. **Choose layouts.** Pick a page for posts and one for the list of posts. CraftPages
   suggests pages that look like an article or a list of cards, and says why. Any page can be
   borrowed as a layout. Prefer dedicated blog pages? **Copy prompt** gives your AI
   ([[Connect an AI]]) a prompt to create them.
2. **Point at the post parts:** where the article goes, the title, date, cover image and
   tags. **Leave out** what belongs to the sample article (a summary box, a reading time, a
   "next article" link). A left-out part is emptied so the layout around it keeps its shape;
   tick **Take it out completely** for a box inside the article's own flow.
3. **Point at the list parts:** the area with cards, one existing card and its fields, the
   pagination and the heading. If the page has no card or pagination, a simple one is used.
4. **Preview with sample posts.** Nothing is written to your site yet.
5. **Latest posts on other pages** (optional): point at a spot on the home page, for
   example, and it keeps showing the newest posts.

You can adjust any part later.

## Write posts

Posts are written in the WordPress block editor (Gutenberg): text, headings, lists, quotes,
images, galleries, tables, embeds and text columns. Pasting from Google Docs keeps the
formatting and drops the clutter. Images go through the same pipeline as everywhere else (resized,
location data removed).

The **Video** block adds a YouTube or Vimeo video as a light player (see [[Videos]]). A
YouTube or Vimeo link pasted on its own line becomes one.

**Code** and **Gist** blocks show code with syntax highlighting: pick the language, a color
theme, line numbers, lines to highlight and a copy button. Typing ` ``` ` or pasting formatted code
starts a Code block. Paste a GitHub gist link and its file comes in as a Code block, linked
to the gist; **Update from GitHub** fetches it again. Either way the highlighting is saved as
plain HTML, so published pages load no highlighter and no script from GitHub.

## Cover and social image

The **cover** shows on the post card and, unless you choose otherwise, when the post is
shared on social networks and in chats. Pick a different **Social image** to share something
else. Share images are cropped to 1200×630 when they aren't that shape: drag the preview to
choose what the crop keeps. With no image, shares show the site's default image from
**SEO**.

Give a post a future date and **Publish** becomes **Schedule**: the post joins the blog at
that time, as long as CraftPages is running on this computer. Then publish the site, or tick
**Deploy to production when a scheduled post goes live** in the blog settings.

## What CraftPages writes

- A page per post, plus the paginated list, tag pages, `feed.xml` and sitemap entries.
- Posts are plain HTML pages in your folder. Drafts stay in `.sitecms/drafts/` until they
  are published.
- Changing a post's address adds a redirect from the old one. Moving the whole blog (Post
  URLs → Post list address, `/blog/` to `/insights/`) redirects the old list address and its
  feed, and offers to point links to the old address at the new one.
- With [[Site details]] describing the business, each post names it as its `publisher`.
- Pages the blog builds are rebuilt on every save. They can't be edited themselves: open them
  from **Pages** to see them as visitors do, and change the layout pages instead.
- Once the blog is published, the layout pages are left off the site, and links to them on
  your other pages point at the blog.

CraftPages never overwrites a page it didn't create.
