/*!
 * CraftPages video player. https://github.com/craftpages (GPL-3.0)
 *
 * A YouTube or Vimeo video that loads nothing from either site until the visitor clicks:
 *   <figure class="cp-video" data-craftpages-video="https://www.youtube.com/watch?v=ID">
 *     <a class="cp-video__poster" href="https://www.youtube.com/watch?v=ID">
 *       <img src="/assets/video/youtube-ID.webp" alt="" width="1280" height="720">
 *     </a>
 *   </figure>
 *   <script src="/assets/craftpages-video.js" defer></script>
 * A bare <div data-craftpages-video="https://youtu.be/ID"></div> works too: it gets a plain
 * dark poster (CraftPages adds the real one when it saves the page).
 *
 * The click plays the video from youtube-nocookie.com (Vimeo: with dnt=1) when the visitor
 * has allowed embedded content in the CraftPages consent banner, or when the video is marked
 * data-craftpages-consent="necessary". Otherwise it asks first, in the video's own frame:
 * play this one, always allow videos, or watch it on YouTube/Vimeo.
 *
 * Options, as attributes on this script tag:
 *   data-ask          "off" plays on the first click when the site has no consent banner
 *   data-notice, data-play, data-always, data-watch: the question's words; by default in
 *   the page's language (<html lang>), English if it has none of its own.
 * Styles in craftpages-video.css: --craftpages-video-radius, --craftpages-video-play (the
 * button's color).
 */
;(function () {
  'use strict'

  if (window.CraftPagesVideo) return

  var ATTR = 'data-craftpages-video'
  var MARK = 'data-craftpages-consent'
  var KEY = 'craftpages-video'
  var script = document.currentScript
  var options = script ? script.dataset : {}

  var TEXTS = {
    en: {
      notice: '%s may set cookies and learn that you watched this video.',
      play: 'Play video',
      always: 'Always allow videos',
      watch: 'Watch on %s',
      label: 'Play video'
    },
    it: {
      notice: '%s può impostare cookie e sapere che hai guardato questo video.',
      play: 'Riproduci il video',
      always: 'Consenti sempre i video',
      watch: 'Guarda su %s',
      label: 'Riproduci il video'
    },
    uk: {
      notice: '%s може встановити cookie й дізнатися, що ви переглянули це відео.',
      play: 'Відтворити відео',
      always: 'Завжди дозволяти відео',
      watch: 'Дивитися на %s',
      label: 'Відтворити відео'
    },
    de: {
      notice: '%s kann Cookies setzen und erfahren, dass Sie dieses Video angesehen haben.',
      play: 'Video abspielen',
      always: 'Videos immer erlauben',
      watch: 'Auf %s ansehen',
      label: 'Video abspielen'
    },
    fr: {
      notice: '%s peut déposer des cookies et savoir que vous avez regardé cette vidéo.',
      play: 'Lire la vidéo',
      always: 'Toujours autoriser les vidéos',
      watch: 'Regarder sur %s',
      label: 'Lire la vidéo'
    },
    es: {
      notice: '%s puede usar cookies y saber que has visto este vídeo.',
      play: 'Reproducir el vídeo',
      always: 'Permitir siempre los vídeos',
      watch: 'Ver en %s',
      label: 'Reproducir el vídeo'
    }
  }
  var lang = (document.documentElement.lang || 'en').toLowerCase().split('-')[0]
  var t = TEXTS[lang] || TEXTS.en
  var text = {
    notice: options.notice || t.notice,
    play: options.play || t.play,
    always: options.always || t.always,
    watch: options.watch || t.watch,
    label: t.label
  }

  /**
   * The styles, from craftpages-video.css next to this script: CraftPages links it in the
   * page's <head> (no flash before this script runs); added here when a page lacks it.
   */
  function addStyle() {
    var frame = document.querySelector('.cp-video__frame')
    if (frame && getComputedStyle(frame).position === 'relative') return
    if (document.querySelector('link[href*="craftpages-video.css"]')) return
    var src = script && script.getAttribute('src')
    if (!src) return
    var link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = src.replace(/craftpages-video\.js([?#].*)?$/, 'craftpages-video.css')
    document.head.appendChild(link)
  }

  // ---------- Links ----------

  /** Seconds from "90", "1m30s", "1h2m3s". */
  function seconds(value) {
    if (!value) return 0
    if (/^\d+$/.test(value)) return Number(value)
    var m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value)
    return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0
  }

  /** { provider, id, hash, start, url } for a YouTube or Vimeo link, or null. */
  function parse(link) {
    var url
    try {
      url = new URL(link, location.href)
    } catch {
      return null
    }
    var host = url.hostname.replace(/^(www|m)\./, '')
    var path = url.pathname.split('/').filter(Boolean)
    var hashTime = /(?:^|&)t=([\dhms]+)/.exec(url.hash.slice(1))
    var start = seconds(
      url.searchParams.get('t') || url.searchParams.get('start') || (hashTime && hashTime[1])
    )
    var id = null
    if (host === 'youtu.be') id = path[0]
    else if (/^(youtube\.com|youtube-nocookie\.com|music\.youtube\.com)$/.test(host)) {
      if (path[0] === 'watch') id = url.searchParams.get('v')
      else if (/^(embed|shorts|live|v)$/.test(path[0])) id = path[1]
    }
    if (id && /^[\w-]{6,20}$/.test(id))
      return {
        provider: 'youtube',
        id: id,
        start: start,
        url: 'https://www.youtube.com/watch?v=' + id + (start ? '&t=' + start + 's' : '')
      }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      var numbers = path.filter(function (part) {
        return /^\d+$/.test(part)
      })
      if (!numbers.length) return null
      var after = path[path.indexOf(numbers[0]) + 1]
      var hash =
        [url.searchParams.get('h'), after].filter(function (h) {
          return h && /^[0-9a-f]{6,}$/i.test(h)
        })[0] || ''
      return {
        provider: 'vimeo',
        id: numbers[0],
        hash: hash,
        start: start,
        url:
          'https://vimeo.com/' +
          numbers[0] +
          (hash ? '/' + hash : '') +
          (start ? '#t=' + start + 's' : '')
      }
    }
    return null
  }

  var NAMES = { youtube: 'YouTube', vimeo: 'Vimeo' }

  function playerUrl(video) {
    if (video.provider === 'youtube')
      return (
        'https://www.youtube-nocookie.com/embed/' +
        video.id +
        '?autoplay=1&rel=0&playsinline=1' +
        (video.start ? '&start=' + video.start : '')
      )
    return (
      'https://player.vimeo.com/video/' +
      video.id +
      '?autoplay=1&dnt=1' +
      (video.hash ? '&h=' + video.hash : '') +
      (video.start ? '#t=' + video.start + 's' : '')
    )
  }

  // ---------- Consent ----------

  function remembered() {
    try {
      return localStorage.getItem(KEY) === 'allow'
    } catch {
      return false
    }
  }

  /** Whether a click on this video may play it straight away. */
  function allowed(box) {
    var mark = box.getAttribute(MARK)
    if (mark === 'necessary') return true
    var consent = window.CraftPagesConsent
    if (consent) return Boolean(consent.get()[mark || 'embeds'])
    return options.ask === 'off' || remembered()
  }

  function allowAlways() {
    if (window.CraftPagesConsent) window.CraftPagesConsent.allow('embeds')
    else
      try {
        localStorage.setItem(KEY, 'allow')
      } catch {
        /* private mode: this video plays, the next one asks again */
      }
  }

  // ---------- The player ----------

  function el(tag, attrs, children) {
    var node = document.createElement(tag)
    for (var name in attrs) {
      if (name === 'text') node.textContent = attrs[name]
      else if (name.slice(0, 2) === 'on') node.addEventListener(name.slice(2), attrs[name])
      else node.setAttribute(name, attrs[name])
    }
    ;(children || []).forEach(function (child) {
      if (child) node.appendChild(child)
    })
    return node
  }

  /** The element the poster and player sit in; made for a bare <div data-craftpages-video>. */
  function frameOf(box, video) {
    var frame = box.querySelector('.cp-video__frame')
    if (frame) return frame
    var poster = box.querySelector('.cp-video__poster')
    frame = el('div', { class: 'cp-video__frame' })
    if (!poster) {
      var title = box.getAttribute('data-title')
      poster = el('a', { class: 'cp-video__poster', href: video.url }, [
        title ? el('span', { class: 'cp-video__title', text: title }) : null,
        el('span', { class: 'cp-video__play', 'aria-hidden': 'true' })
      ])
    }
    box.insertBefore(frame, poster.parentNode === box ? poster : box.firstChild)
    frame.appendChild(poster)
    return frame
  }

  function play(box, video) {
    var frame = frameOf(box, video)
    var title = box.getAttribute('data-title') || NAMES[video.provider]
    frame.textContent = ''
    var player = el('iframe', {
      src: playerUrl(video),
      title: title,
      allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture; web-share',
      allowfullscreen: '',
      referrerpolicy: 'strict-origin-when-cross-origin'
    })
    frame.appendChild(player)
    box.setAttribute('data-playing', '')
    player.focus()
  }

  function ask(box, video) {
    var frame = frameOf(box, video)
    if (frame.querySelector('.cp-video__ask')) return
    var name = NAMES[video.provider]
    var panel = el('div', { class: 'cp-video__ask', role: 'group', 'aria-label': text.label }, [
      el('p', { text: text.notice.replace('%s', name) }),
      el('div', { class: 'cp-video__actions' }, [
        el('button', {
          type: 'button',
          text: text.play,
          onclick: function () {
            play(box, video)
          }
        }),
        el('button', {
          type: 'button',
          class: 'cp-video__quiet',
          text: text.always,
          onclick: function () {
            allowAlways()
            play(box, video)
          }
        }),
        el('a', {
          class: 'cp-video__quiet',
          href: video.url,
          target: '_blank',
          rel: 'noopener',
          text: text.watch.replace('%s', name)
        })
      ])
    ])
    frame.appendChild(panel)
    panel.querySelector('button').focus()
  }

  function setUp(box) {
    if (box.hasAttribute('data-cp-ready')) return
    var video = parse(box.getAttribute(ATTR))
    if (!video) return
    box.setAttribute('data-cp-ready', '')
    box.setAttribute('data-provider', video.provider)
    if (!box.classList.contains('cp-video')) box.classList.add('cp-video')
    var poster = frameOf(box, video).querySelector('.cp-video__poster')
    if (poster && !poster.hasAttribute('aria-label')) {
      var title = box.getAttribute('data-title')
      poster.setAttribute('aria-label', text.label + (title ? ': ' + title : ''))
    }
  }

  document.addEventListener('click', function (event) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    var poster = event.target.closest && event.target.closest('.cp-video__poster')
    var box = poster && poster.closest('[' + ATTR + ']')
    var video = box && parse(box.getAttribute(ATTR))
    if (!video) return
    event.preventDefault()
    if (allowed(box)) play(box, video)
    else ask(box, video)
  })

  function start() {
    addStyle()
    Array.prototype.forEach.call(document.querySelectorAll('[' + ATTR + ']'), setUp)
  }

  window.CraftPagesVideo = { parse: parse, setUp: setUp }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()
