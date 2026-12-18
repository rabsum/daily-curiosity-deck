# daily-curiosity-deck

A daily, swipeable deck mixing a Wikipedia historical milestone, a Metropolitan Museum of Art artwork, and an Open Trivia DB question — seeded by the current date and running entirely in the browser.

## Features

- **Room 01 · History** — fetches today's curated historical highlight from the Wikipedia REST API (with random summary fallback).
- **Room 02 · Gallery** — displays an artwork from The Metropolitan Museum of Art Collection API with image, artist, and medium details.
- **Room 03 · Parlour** — interactive multiple-choice trivia card from Open Trivia DB.
- **Tactile deck** — swipe, drag, arrow keys, or click behind cards with GSAP transitions and `prefers-reduced-motion` support.
- **Cabinet & sharing** — save favourite cards to `localStorage`, share the active card via URL hash, and gracefully fall back to cached cards offline or on rate limits.

## Data sources

- [Wikipedia REST API](https://en.wikipedia.org/api/rest_v1/)
- [The Metropolitan Museum of Art Collection API](https://metmuseum.github.io/)
- [Open Trivia DB](https://opentdb.com/api_config.php)

## Live demo

Served from GitHub Pages: https://rabsum.github.io/daily-curiosity-deck/

## Development

```bash
test -f index.html && grep -qi '<title>' index.html && for f in *.js; do node --check "$f" || exit 1; done
```

## License

MIT
