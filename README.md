# daily-curiosity-deck

A daily swipeable deck mixing Wikipedia highlights, art museum pieces and a trivia challenge.

## Live demo

After publishing, the site is served from GitHub Pages (GitHub Actions source).

## Development

```bash
test -f index.html && grep -qi '<title>' index.html && for f in *.js; do node --check "$f" || exit 1; done
```

## License

MIT
