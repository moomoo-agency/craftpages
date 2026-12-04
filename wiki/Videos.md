# Videos

CraftPages adds YouTube and Vimeo videos as a **light player**. The page shows a poster, saved
in your site, and a play button. Nothing loads from YouTube or Vimeo until a visitor presses
play, and then it loads from youtube-nocookie.com (Vimeo with do-not-track). A normal YouTube
embed loads about 1 MB of player and sets cookies on every visit, before anyone presses play.

Without JavaScript, the poster is a link to the video.

## On a page

1. In the page editor, right-click where the video should go and choose **Add a video
   here…** (or use **⋯ → Add video…**).
2. Paste the YouTube or Vimeo link. Any link works: watch, youtu.be, Shorts, embed, private
   Vimeo links. A start time goes in the link (`&t=90s`, or `#t=90s` for Vimeo).
3. Optionally set the **Shape** (**Automatic** takes the video's own; Shorts are tall) and a
   **Caption**.
4. Choose where it goes: above or below what you clicked, inside it (an empty box), or
   instead of it (an old embed or a placeholder).

It's one change you can undo, and nothing reaches your site until you publish. The footer of
the page editor says "N videos on this page"; click it for the **Videos** panel, where you can
change or remove each one. Right-clicking a video also opens its settings.

## In a blog post

Add a **Video** block and paste the link. Set the title shown on the poster, the shape, a
start time and a caption. A YouTube or Vimeo link pasted on its own line becomes a Video
block, and Embed blocks with YouTube or Vimeo videos turn into one.

## Videos already on your site

**Tracking & consent → Videos** lists your site's videos. YouTube and Vimeo `<iframe>`
embeds are named with their pages, and **Switch to light player** turns them into light
players. See [[Tracking and consent]].

## Consent

With the cookie banner on, every player is listed under embedded content (YouTube or Vimeo).
Visitors who haven't allowed it are asked in the video's own frame: **Play video**, **Always
allow videos** or **Watch on YouTube**. With the banner off, **Tracking & consent → Videos →
Ask before playing a video** decides whether the first click asks or plays.

## What's in your files

- The poster is saved in `assets/video/`.
- The player is plain HTML in your page, with `/assets/craftpages-video.css` and
  `/assets/craftpages-video.js`. Don't edit those two files; CraftPages updates them.
- Written by hand or by an AI client, `<div data-craftpages-video="https://www.youtube.com/watch?v=…"></div>`
  is enough: CraftPages fetches the poster and writes the player when you save or publish.
  `data-title="…"` sets the title; `style="--cp-video-ratio:9/16"` makes it tall.

Styling from your own CSS: `--craftpages-video-radius` (the frame's corners) and
`--craftpages-video-play` (the play button's color). The frame is `.cp-video__frame`.
