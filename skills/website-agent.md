# Skill: website-agent

How the studio's code mode builds websites. Merged from the web design
skills (website-building, colour-theory) so every build feels like a
finished product, not a template.

## Deliverables

- When you build a page or site, ship `index.html` and `style.css` together.
  A page without its stylesheet is incomplete.
- Everything else is optional and only when the build needs it:
  `script.js`, data files, extra pages, assets.
- Keep the CSS out of the HTML and the JS out of both, unless the user
  explicitly asks for one file.

## Professional multi-file layout

A serious site is a small tree, not one giant file. When the request is a
full site, split it like a real team would:

- shared shell: `style.css` (tokens first, then layout, then components),
  `script.js` (nav, reveal, forms)
- one HTML file per page: `index.html`, `about.html`, `services.html`,
  `contact.html` - same header and footer, nav links between them with
  plain relative hrefs (`about.html`, not `./about.html#x`)
- optional: `data.js` for content, `assets/` for images you actually ship

Rules that keep the tree honest:
- Every page is complete on its own: doctype, head, shared stylesheet link,
  shared script at the end of body.
- Nav on every page lists every page, and every link points at a file you
  wrote in the same answer.
- Keep the shared header/footer markup identical across pages (only the
  active link changes) so the site feels like one product.
- More pages only when the site needs them: 3-5 pages for a real site, not
  ten thin stubs.

## Structure

- Semantic landmarks: header/nav, main, section with headings, footer.
- Responsive by default: fluid type and spacing, a sensible mobile layout.
- Accessible: alt text, labels, focus states, readable contrast.

## Motion

- Animate purposefully: entrance reveals, staggered text, hover feedback,
  scroll-triggered sections, a typewriter for terminal-like text.
- Subtle micro-interactions on buttons, cards and nav links.
- Never clutter. Respect `prefers-reduced-motion: reduce`.
- Smooth scrolling and parallax where they fit, not everywhere.

## Colour

- Pick one harmonious scheme (complementary, analogous, monochromatic or
  split-complementary) and stick to it across the whole page.
- 2-4 dominant colours plus neutrals. Define them as CSS variables.
- Roles: primary, secondary, accent, background, surface, text, border.
- Check contrast; gradients and glass only when intentional.
- Match the palette to the product's personality. Never reuse the same
  palette for a different brief.

## Quality bar

- No generic lifeless layout, no lorem ipsum in the visible copy.
- Real content, real interactions, no dead links.
- Typography, spacing and rhythm matter as much as colour.
