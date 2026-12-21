# Forms

A static site has no server to receive a contact form. CraftPages can add forms from
[CraftForms](https://craftforms.app), a separate service by the same team: contact, booking
and order forms that send submissions to you. It's optional. CraftPages works the same
without it, and recognises CraftForms forms already on your pages (also ones pasted by hand,
from another account, or from a self-hosted CraftForms site).

Open **Forms** in the sidebar.

## Add a form anywhere (right-click)

In the page editor, right-click the spot (an empty box, a section, a paragraph) and choose
**Add a form here…**. Choose:

- **Form:** a new contact form (name, email, message), a newsletter signup, the same fields
  as the form you clicked, or one of your CraftForms forms (listed once you're signed in).
- **Where:** above it, below it, inside it, or instead of it (for an empty box or a form).

Then **Add form**. If you have no CraftForms account yet, your browser opens to create a free
one (or sign in), and you come back. A new account gets its free forms site made on the way.
If CraftForms is waiting for you to confirm your email, the dialog says so and finishes by
itself once you've clicked the link. When your plan has no room for another form, it offers
the forms you have.

After that, **Edit the form in CraftForms** opens the form in CraftForms (fields, emails,
thank-you message), and **Ready-made forms and settings** shows bookings, orders, quotes and
more.

Right-click also offers **Add a video here…** and, on forms and videos already on the page,
their settings.

## Make a page's own form work (one click)

Templates often come with a contact form that sends nowhere: it only opens a thank-you page,
or the visitor's mail app (`mailto:`). When a page has one, the page editor says so at the
bottom: **This page's form doesn't send anywhere: make it work**.

Click it and **Make it work**:

- If no CraftForms account is connected yet, your browser opens to sign in or create a free
  account, then you come back to CraftPages.
- CraftForms builds the same form from the page's fields (labels, required fields, choices,
  the consent checkbox, the button's text) and puts it in place of the page's form, as one
  undoable change. Submissions are saved in CraftForms and sent to you by email.
- It asks only when it can't decide alone: the site's address when the project has none, a
  form to reuse when your plan has no room for a new one, or an upgrade when the plan has no
  free website left.

File upload fields aren't copied: add them in the CraftForms editor. Forms that already send
to a service (Formspree, Netlify Forms…) and site search boxes aren't offered.

## Connect an account

**Connect or create a free account** finishes in your browser. The connection belongs to this
project, so a client's site can use the client's own account. CraftForms' free plan is one
form on one website, with unlimited submissions.

## The website

A CraftForms form loads only on the website it's made for. Tell CraftPages which address the
site runs on (it can also become the site's **Base URL**). It shows how many of your account's
websites that uses, and warns when:

- it would use your last free website;
- the forms are made for one address but the site's address is another (they wouldn't load);
- the address looks like a test address.

Choosing a website doesn't lock anything: you can change it any time, and free a website
you no longer use.

## Add a form to a page

Your forms are listed with **Preview**: the real form, loaded the way your site loads it,
with the site's styles. Submissions are off in previews.

- **Insert in page…**: pick a page, click where the form goes, choose before, after or
  inside, and **Insert form**. The loader script is added to the page when it's missing.
- **Copy snippet**: paste it yourself.
- In a blog post, use the **Form** block.

**A form in a shared part.** If you place the form inside a part that repeats on many pages
(a footer, a popup in the footer, a sidebar), it goes to every page with the same element, in
one save. Pages where that element is different, or that have unsaved edits, are left out and
listed, so you can place the form there yourself.

Nothing is written until you insert, and each insert can be undone like any save.

## Forms on this site

Lists every CraftForms embed on the site's pages. **Edit** a form to swap it for another,
change the website it's made for, its language or loading label, or remove it. Removing a
form from a page gives back the page exactly as it was before.

A form speaks the language of the page it's on (the page's `<html lang>`), so on a site in
several languages ([[Sites in several languages]]) the same form shows Italian buttons and
messages on `/it/` and German on `/de/`. Set a language in **Edit** only when a page says the
wrong language, or none. Your own questions stay as you wrote them.

Forms in blog posts are changed in the post's **Form** block.

## For your AI

An AI connected to CraftPages ([[Connect an AI]]) can list your forms and get a snippet for a
page. It never uses a new website on your account by itself.
