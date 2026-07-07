# Icons

Place PNG icons here:
- icon16.png   (16×16)
- icon48.png   (48×48)
- icon128.png  (128×128)

A simple calendar icon on a blue (#0052CC) background works well.
You can generate them from the SVG below using any image editor or
an online SVG-to-PNG converter (e.g. https://svgtopng.com).

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="16" fill="#0052CC"/>
  <rect x="20" y="28" width="88" height="80" rx="8" fill="white"/>
  <rect x="20" y="28" width="88" height="28" rx="8" fill="#0052CC"/>
  <rect x="20" y="44" width="88" height="12" fill="#0052CC"/>
  <rect x="36" y="12" width="12" height="24" rx="6" fill="#0052CC"/>
  <rect x="80" y="12" width="12" height="24" rx="6" fill="#0052CC"/>
  <rect x="32" y="72" width="20" height="8" rx="4" fill="#0052CC"/>
  <rect x="32" y="88" width="30" height="8" rx="4" fill="#0052CC"/>
  <rect x="60" y="72" width="20" height="8" rx="4" fill="#0052CC"/>
</svg>
```

For quick testing without real icons, you can temporarily remove the
"icons" section from manifest.json — the extension will still load
with a default grey puzzle-piece icon.
