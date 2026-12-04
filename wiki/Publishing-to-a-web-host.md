# Publishing to a web host (FTP, FTPS, SFTP, Neocities, statichost.eu)

Any hosting that gives you an FTP or SFTP login can serve your site: shared hosting,
cPanel, Plesk, a VPS. CraftPages uploads the site folder there, the same way it publishes to
Cloudflare.

## 1. Add the server

1. **App settings → Deploy connections → Add FTP / SFTP server…**
2. **Type:** choose **SFTP** if your host offers it (most do), otherwise **FTP / FTPS**.
   Keep **Encrypt (FTPS)** on unless the server refuses it: plain FTP sends your password
   and files readable by anyone on the network.
3. **Server**, **Port** and **User name:** from your hosting control panel (e.g.
   `ftp.example.com`, port 22 for SFTP, 21 for FTP).
4. **Sign in with** a password, or for SFTP a key file (usually in `~/.ssh`). The password
   is kept in your system keychain, never in the site folder.
5. **Test connection.** For SFTP, the server's key is trusted the first time. If it ever
   changes, CraftPages stops and asks.

### Pagehaus

For [Pagehaus](https://pagehaus.app), **Add Pagehaus…** fills in the server and port (SFTP,
`sftp.pagehaus.app`, 2022). Add your site name and password. CraftPages checks the server
against the keys Pagehaus publishes, even on the first connection. In **Project settings →
Deploy** the folder stays empty, and the base URL becomes your
`https://<site>.pagehaus.site/` address if the project has none.

### Neocities

[Neocities](https://neocities.org) has no FTP login; CraftPages publishes through its API
instead (1.6 and later).

1. In Neocities, open **Settings**, choose your site and copy its **API key**.
2. In CraftPages, **App settings → Deploy connections → Add Neocities…**, paste the key and
   **Add connection**. CraftPages checks the key and shows which site it belongs to
   (`<site>.neocities.org`). One key is one site; add a connection per site.
3. In **Project settings → Deploy**, choose it. Leave the folder empty; the base URL becomes
   `https://<site>.neocities.org/` if the project has none.

Publishing works as with any web host: only changed files go up, and files CraftPages
didn't upload (Neocities' own `neocities.png`, say) are left alone. A few things differ:

- **Free sites take web files only** (HTML, CSS, JavaScript, images, fonts, PDF and similar;
  see Neocities' list of allowed types). Anything else, such as video or `.htaccess`, is
  skipped, and the publish message names it. Supporter sites take any file.
- **Your 404 page** (`404.html`) also goes up as `not_found.html`, the page Neocities shows
  for a missing address.
- **Redirects** aren't supported by Neocities, so CraftPages doesn't write `.htaccess` for it.
- The publish record lives in `_craftpages/manifest.json` on the site.

### statichost.eu

[statichost.eu](https://www.statichost.eu) is EU static hosting. CraftPages publishes the
way its own command-line tool does: the whole site as one upload (1.6 and later).

1. On [builder.statichost.eu](https://builder.statichost.eu), create the site (any name),
   then under **Account** create an **API token**.
2. In CraftPages, **App settings → Deploy connections → Add statichost.eu…**: the **Site
   name** as it appears in statichost.eu (e.g. `my-site`) and the token. The token is
   checked when you first publish. Add a connection per site.
3. In **Project settings → Deploy**, choose it. The base URL becomes
   `https://<site>.statichost.page/` if the project has none; change it if your team has
   another address or you've added your own domain there.

Differences from an FTP host:

- **Every publish sends the whole site**, and statichost.eu replaces what was there, so the
  live site always matches the folder.
- statichost.eu reads **`_redirects`** and **`_headers`** (like Cloudflare), so they go up
  and `.htaccess` doesn't. Blog redirects and the year-long cache setting work through them.
- Your `404.html` is its "not found" page.
- CraftPages can't read anything back from statichost.eu, so it can't warn you when someone
  else published there in the meantime.

## 2. Pick the site's folder

In **Project settings → Deploy**, choose the server connection, then the **Folder on the
server**. Hosts usually serve sites from `public_html`, `www` or `htdocs`; you can browse the
server and pick it. Empty means the folder the login starts in.

## 3. Publish

Click **Publish site**. CraftPages:

- uploads only files that changed since the last publish, images and stylesheets before
  pages, so a page never points at a file that isn't there yet;
- then removes files you deleted from the folder;
- **never deletes files it didn't upload.** Anything else in the server folder (an old site,
  a `cgi-bin`, another app) is left alone.

To know what it uploaded, CraftPages keeps a small list on the server, in
`.craftpages/manifest.json` inside the site's folder.

Storage services with FTP access, such as Bunny Storage, work too, including ones that
create folders on upload and don't allow renaming files.

If the server folder already holds files that CraftPages didn't publish, the first publish
says so and asks before uploading. Files with the same names are replaced, the others kept.

## Redirects and `.htaccess`

Most shared hosts run Apache, which reads redirects from `.htaccess`, not `_redirects`.
When you publish to a server, CraftPages writes your redirects (**SEO → Redirects**) and the
blog's into a marked block in `.htaccess` and leaves the rest of the file alone. The 404 page
can be added there too ([[SEO]]). `.htaccess` is the one dot-file that is
uploaded to a server.

## Going back

A server keeps no versions of its own. To put an older version live, open
**Publish → Publish history**, **Restore…** the version you want into the folder, then
publish. See [[Publishing]].
