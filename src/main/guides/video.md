# Video: YouTube and Vimeo (CraftPages)

Use this when the user asks for a video on a page ("embed this YouTube video", "add our
Vimeo clip to the homepage"). CraftPages ships a light player; your job is only one tag.

## Why not an iframe

A YouTube `<iframe>` loads about 1 MB of player and sets cookies on every page view, before
the visitor does anything. CraftPages' player shows a poster stored in the site and loads
nothing from YouTube or Vimeo until the visitor presses play. Visitors who haven't allowed
embedded content (CraftPages' cookie banner) are asked first, in the video's frame.
**Never add a YouTube or Vimeo `<iframe>`**; use the tag below.

## Adding a video

Put this where the video goes; the attribute holds the normal link to the video:

```html
<div data-craftpages-video="https://www.youtube.com/watch?v=VIDEO_ID"></div>
```

- Any YouTube or Vimeo link works: watch, youtu.be, Shorts, embed, private Vimeo links.
  A start time goes in the link (`&t=90s`, or `#t=90s` for Vimeo).
- Optional: `data-title="…"` (shown on the poster, and the player's name for screen
  readers). Add a `<figcaption>` after it inside a `<figure>` if the user wants a caption.
- The tag sizes itself to the width of its container (16:9). For a Short or a tall video
  add `style="--cp-video-ratio:9/16"`; also `4/3` and `1/1`.

That's all. When the user saves the page in CraftPages or publishes, CraftPages downloads the poster into
`assets/video/`, writes the full player markup in place of the tag, and adds the player's
stylesheet and script to the page's `<head>`. Don't write those yourself, and don't edit
`/assets/craftpages-video.js` or `.css`.

The user can also do this without you: page editor → ⋯ → Add video…, or the Video block
in a blog post. Existing YouTube/Vimeo iframes can be converted on the Tracking & consent
screen ("Switch to light player").

## Styling

- `--craftpages-video-radius`: corner radius of the frame (default 0).
- `--craftpages-video-play`: the play button's color (default dark grey; YouTube red or
  Vimeo blue on hover).
- The frame is `.cp-video__frame`, the caption a plain `<figcaption>`; style them from the
  site's CSS like any element.

## Consent

With the cookie banner on, every player is listed under "Embedded content" (YouTube or
Vimeo) and asks before playing until the visitor allows it. Marking YouTube "necessary"
on the Tracking & consent screen lets it play on the first click.
