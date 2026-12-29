# HobbyDesk design

White screens, ink blue, IBM Plex Sans, and a solid-ruled grid.

- **Colors** live in `:root` at the top of `css/styles.css`. Recolor the app by
  changing `--accent`, `--accent-soft` and `--on-accent`.
- **Green and red** only ever mean profit and loss.
- **Grid:** cells run edge to edge, split by 2px accent rules. Corners are square.
- **Headline number:** one solid accent block at the top of each dashboard tab.
- **Type:** sentence case, no all-caps labels, nothing smaller than 12px.
- **Buttons:** filled accent for the main action, accent outline for the rest.
- **Logo:** "HobbyDesk" in Instrument Sans (stored as a drawn shape, so no extra
  font loads) with a rising arrow. It is defined once in `index.html`.
