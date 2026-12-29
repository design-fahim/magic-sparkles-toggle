# Magic Sparkles Toggle

One oversized liquid-glass switch on a full screen of water. Turn it on and the page goes from ice blue to deep blue, the sparkle fills in, and stars drift out.

Plain HTML, CSS and JavaScript with a small WebGL renderer. No dependencies, no build step.

![Magic on, with stars](docs/on.jpg)

| Off | Switching |
| --- | --- |
| ![Off](docs/off.jpg) | ![Mid-switch, the wave carrying the colour out](docs/switching.jpg) |

## What it does

- **Hover squeeze.** The knob gently narrows and widens while the water drifts slowly. Nothing else changes.
- **Squeeze-slide.** On click the knob stretches, thins and slides across in one continuous 1.9-second motion, the same both ways.
- **One wave.** Hovering sets slow rings drifting outward from the toggle. A click adds no new ripple: it hurries that same wave out to the edge of the screen, the colour riding with it, then it eases back to the slow drift.
- **Star burst.** Switching on releases soft blue stars, then a few stay and twinkle.
- **Concentric radius.** Knob and track are true capsules. The gap stays even at rest and through the slide.

It is a real `<button role="switch">`, so keyboard and screen readers work. Touch skips the hover effect. With `prefers-reduced-motion` the knob fades instead of sliding, with no rushing wave or burst.

## Run it

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## How it stays light

- **At rest** the page is drawn once at full quality. With magic off and nothing moving, the loop stops. With magic on, only the twinkling stars are redrawn, over a stored picture of the water.
- **In motion** the water is painted in a small buffer and scaled up. The glass has its own small canvas, so it stays sharp.
- **Under load** resolution steps down through `TIERS` while things move, and full quality returns when they settle.

Without WebGL it falls back to a simpler CSS and SVG version.

## Adjust it

All in `main.js`:

| What | Where |
| --- | --- |
| Slide length | `DURATION` |
| Wave rush on click | `SURGE` |
| Toggle size | `layout()` |
| Resolution while moving | `TIERS` |
| Water colours | `tone()` in the shader |
| Star colours | `TINTS` |

## Files

- `index.html`: markup and the fallback icon
- `style.css`: layout and the no-WebGL look
- `main.js`: motion, shaders, stars

## Licence

[MIT](LICENSE)
