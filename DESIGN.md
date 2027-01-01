---
name: Mushood portfolio
description: A personal site in the Axentra identity, where Mushood's name and portrait lead.
colors:
  paper: "#f1efe9"
  paper-2: "#e7e4dc"
  ink: "#0e0e0c"
  muted: "#5f5c55"
  line: "#d4d0c5"
  cobalt: "#2b36f5"
  cobalt-600: "#1f28c9"
  lime: "#d4ff3f"
  white: "#fff"
  error: "#c2261d"
  fg-soft-on-dark: "rgb(255 255 255 / 0.78)"
  rule-on-dark: "rgb(255 255 255 / 0.25)"
  control-on-dark: "rgb(255 255 255 / 0.75)"
  error-on-dark: "#ffd1cc"
  code-comment: "#a29e94"
  code-keyword: "#aab1ff"
  code-number: "#ffb08a"
  code-name: "#86dcea"
typography:
  display:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "min(15vw, 30svh, 13.5rem)"
    fontWeight: 700
    lineHeight: 0.82
    letterSpacing: "-0.04em"
  page-title:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(3rem, 8vw, 6rem)"
    fontWeight: 700
    lineHeight: 0.95
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 5vw, 4.5rem)"
    fontWeight: 650
    lineHeight: 1
    letterSpacing: "-0.035em"
  post-title:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 5vw, 3.5rem)"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "-0.035em"
  row-title:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.625rem, 3vw, 2.5rem)"
    fontWeight: 650
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  item-title:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 650
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  lead:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.25rem, 1.9vw, 1.625rem)"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.6
  button:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 600
    lineHeight: 1.1
  small:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, Menlo, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.9
  code:
    fontFamily: "JetBrains Mono, ui-monospace, Menlo, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.7
rounded:
  focus: "4px"
  code-inline: "6px"
  media-sm: "12px"
  bubble: "16px"
  lg: "20px"
  pill: "999px"
spacing:
  gutter: "1.25rem"
  gutter-md: "2rem"
  gutter-xl: "3.75rem"
  section: "6rem"
  section-md: "8rem"
  header: "4.5rem"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "0.6rem 1.4rem"
    height: "46px"
  button-primary-hover:
    backgroundColor: "{colors.cobalt}"
    textColor: "{colors.white}"
  button-outline:
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "0.6rem 1.4rem"
    height: "46px"
  button-outline-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  button-lime:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "0.6rem 1.4rem"
    height: "46px"
  button-lime-hover:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
  chip:
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0.4rem 1rem"
    height: "44px"
  chip-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  input:
    textColor: "{colors.ink}"
    rounded: "0px"
    padding: "0.6rem 0"
    height: "48px"
  cover-media:
    backgroundColor: "{colors.paper-2}"
    rounded: "{rounded.lg}"
  code-block:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.code}"
    rounded: "{rounded.lg}"
    padding: "1.25rem"
  chat-message:
    backgroundColor: "{colors.paper-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.bubble}"
    padding: "0.7rem 1rem"
  chat-message-user:
    backgroundColor: "{colors.cobalt}"
    textColor: "{colors.white}"
---

# Design System: Mushood portfolio

## Overview

**Creative North Star: "The engineer in front of his own name"**

On the home page the cut-out portrait stands in front of the name, on a cobalt field. The picture is the idea: an individual inside the Axentra brand. Mushood founded Axentra, so the site takes its palette and type from axentra.dev, but it is a personal site. The name is the wordmark and the Axentra logo is not used.

The pages are built from flat fields (paper, cobalt, ink), large Bricolage Grotesque titles, pill controls and hairline rows. Articles are quieter: one narrow column on paper, with ink code blocks. The theme is light only, by choice.

These differences from Axentra are deliberate:

- No marquee, rotating phrase, count-up statistics, carousel or stacked closing calls to action.
- No small label above headings and no 01 to 04 numbering.
- Form borders use `muted`, not `line`. `line` is 1.34:1 on paper and fails the WCAG 3:1 minimum for controls.
- The name is the wordmark.
- The home hero name is larger than the usual display cap, because of the layout Mushood chose.

**Key Characteristics:**

- Paper ground, cobalt and ink fields, lime only on the dark ones.
- Poster-size titles in Bricolage Grotesque, text in Inter.
- Pill buttons and chips, underline form fields.
- Rows separated by 1px rules instead of boxes.
- Flat surfaces.
- Works without JavaScript.

## Colors

Warm off-white and near-black, one saturated blue and one acid green.

### Primary

- **Cobalt** (`cobalt`): the hero, the title band on list and resume pages, the contact section, the 404 page. On paper it is the accent: link hover, body links, focus ring, text selection, the visitor's chat bubble.
- **Deep Cobalt** (`cobalt-600`): hover colour of links inside article and project text.

### Secondary

- **Lime** (`lime`): the accent on dark fields. Filled buttons, the home title line, the first service heading, contact link labels, focus and selection on dark, code strings.

### Neutral

- **Paper** (`paper`): page background, and text on ink.
- **Paper Shade** (`paper-2`): the about section, inline code, chat replies, image placeholders.
- **Ink** (`ink`): text, primary button, footer, services section, code blocks, chat header.
- **Muted** (`muted`): secondary text and form borders on paper.
- **Line** (`line`): decorative 1px dividers only.
- **White** (`white`): text on cobalt and ink.
- **Error** (`error`, `error-on-dark` on dark fields): invalid fields and failed form submission.

Code syntax colours (`code-comment`, `code-keyword`, `code-number`, `code-name`, plus lime for strings and paper for plain text) are used only on ink.

### Named Rules

**The Lime on Dark Rule.** Lime sits only on ink or cobalt. On paper it is about 1:1 and invisible. A lime button is allowed on those fields; lime text on paper is not.

**The Role Variables Rule.** Components use `--fg`, `--fg-soft`, `--rule`, `--control`, `--accent`, `--accent-hover` and `--invalid`. The `.on-dark` class redefines them, so a component never names a colour twice. `.on-dark` paints ink; `.hero`, `.contact`, `.page-band` and `.not-found` override the background to cobalt.

## Typography

**Display Font:** Bricolage Grotesque (600 to 700)
**Body Font:** Inter (400 to 600, with italic)
**Label/Mono Font:** JetBrains Mono (400 to 500)

All three are self-hosted latin subsets under SIL OFL 1.1, with `font-display: swap`. Headings are tightly tracked and balanced; paragraphs use `text-wrap: pretty`.

### Hierarchy

- **Display** (`display`): the home hero name only. The first line is 0.5em of the second (0.405em below 768px, where the size is `(100vw - 2 * gutter) * 0.244`). On short screens it is at most 30svh.
- **Page title** (`page-title`): the `h1` of work, writing, resume, project and 404 pages.
- **Headline** (`headline`): section titles and the years on the writing page.
- **Post title** (`post-title`): article `h1`.
- **Row title** (`row-title`): project rows, service headings, the latest post, large project cards.
- **Item title** (`item-title`): project cards, roles, the footer name.
- **Lead** (`lead`): the about opening and project taglines.
- **Body** (`body`): all running text. Article text is 1.7 line height, 1.125rem from 768px, in a column up to 40rem.
- **Button** (`button`) and **Small** (`small`): controls and metadata.
- **Mono** (`mono`) and **Code** (`code`): dates and role periods; code blocks, which are 0.875rem from 768px.

### Named Rules

**The 96px Rule.** Display type stops at 96px (6rem). The home hero name is the only exception, up to 216px.

**The No Ligatures Rule.** Code sets `font-variant-ligatures: none`, so `<=>` and `!=` read as typed.

## Layout

The container (`.wrap`) is `min(1320px, 100% - 2 * gutter)`. The gutter steps from `gutter` to `gutter-md` at 768px and `gutter-xl` at 1280px. Sections are padded `section`, or `section-md` from 768px. The header is `header` tall.

- **Split** (`.split`): title left, content right, 5fr 7fr from 1024px. The writing grid uses the same ratio.
- **Covers:** one column, three from 768px (`.covers`), two for the portfolio (`.covers-large`).
- **Label and value:** roles and skill groups use a 12.5rem label column from 768px; facts and contact links use 6rem.
- **Sticky titles:** from 1024px, resume section titles and writing years stay while their content scrolls.
- **Reading pages:** from 1024px, code and figures step 4rem past each side of the text column (9rem for project figures).

Breakpoints are 480, 640, 768, 1024 and 1280px. Below 1024px the navigation is a full-screen panel and the chat button shows only its icon. Below 480px the header contact button is hidden and the hero shows its own. Below 768px the chat panel fills the screen under the header.

## Elevation & Depth

Flat. No gradients, no glass, and no shadows on page content. Depth comes from changing the field colour, from 1px rules, and from the portrait overlapping the name.

The one exception in the code is the floating chat panel from 768px, which sits above the page.

### Shadow Vocabulary

- **Chat float** (`box-shadow: 0 24px 60px -20px rgb(14 14 12 / 0.5)`): `.chat-container` only.

### Named Rules

**The Flat Rule.** Do not add shadows, gradients or blur to page content.

## Shapes

- **Pill** (`pill`): buttons, chips, the skip link, the copy button.
- **Large** (`lg`): project covers, code blocks, the chat panel.
- **Bubble** (`bubble`): chat messages.
- **Small media** (`media-sm`): article images and the hover cover on project rows.
- **Small** (`code-inline`, `focus`): inline code and the focus ring.
- **Circle:** avatars and the chat send and close buttons.
- **Square:** form fields, which are a single bottom border.

Rules are 1px. Control borders, table header rules and field underlines are 1.5px (chips and the copy button use 1px). Icons are inline SVG symbols from `scripts/templates/icons.svg`, filled with `currentColor`.

## Components

### Buttons

Solid pills with no shadow. At least 46px tall, with a 1.5px border that is transparent unless the variant is outline.

- **Primary** (`.btn-primary`): ink on paper; hover turns cobalt. In the header over a cobalt field it is lime, hovering to white.
- **Outline** (`.btn-outline`): border in `--fg`; hover fills ink with paper text.
- **Lime** (`.btn-lime`): the main action on cobalt or ink; hover turns white.
- **Quiet** (`.btn-quiet`): no fill; the chat toggle.
- **States:** active moves down 1px; busy (`aria-disabled="true"`) is 55% opacity with a progress cursor; an icon in a link button moves 3px on hover (up and right for the external links on project pages). Focus is a 2px `--accent` outline, 3px off.

### Chips

`.chip` (portfolio filters, 44px) and `.chat-suggestion` (40px): transparent pill with a 1px `--control` border. Hover and `aria-pressed="true"` fill ink. Filters carry a smaller count and are hidden without JavaScript.

### Project covers and rows

- **Cover** (`.cover`): a 16:10 image, title, tagline and arrow, with no box around them. Hover zooms the image to 1.03 and moves the arrow 4px.
- **Index row** (`.index-row`): name, tagline and arrow between 1px rules. From 1024px with a hover pointer, a 250px cover appears on hover or focus.
- **Transition:** a cover grows into the image on its project page through a cross-document view transition.

### Role and post rows

Hairline rows (`.role`, `.post-row`): a top rule, a Bricolage title, then muted text. Dates are mono.

### Inputs

Labelled underline fields: small semibold label, 48px minimum, 1.5px `--control` bottom border. Focus colours the border `--accent`. An invalid field (`aria-invalid="true"`) gets a 3px `--invalid` border and its message below it in `--invalid`. Form status text sits beside the button and uses `--accent` or `--invalid`.

### Navigation

The header is the wordmark "Mushood", the links, the chat toggle and a "Get in touch" button. Over a cobalt field it takes the cobalt background (`data-over`); elsewhere it is paper. It is sticky when JavaScript runs. Links show an underline on hover and on the current page. The mobile panel sets links in Bricolage at 2.25rem.

### Page band

Inner pages except articles and projects open with `.page-band`: a cobalt field with the page title and an intro, continuing the home hero.

### Code block

Ink box with highlight.js colours and a pill "Copy" button at top right that turns lime on hover. It scrolls sideways and is keyboard focusable.

### Chat panel

A non-modal dialog: ink header with a round avatar, paper body, paper-2 replies, cobalt visitor messages, an underline input and a round ink send button.

### Home hero

Name, then lime title, one sentence and a lime "See the work" button; the portrait is absolute from 768px, standing on the bottom edge. On wide screens it covers part of the name's last letters; on tablets it stands just below them. On load the name and portrait rise 2.5rem once. Nothing animates on scroll.

## Do's and Don'ts

### Do:

- **Do** put lime only on ink or cobalt.
- **Do** use the role variables and `.on-dark` for anything that can sit on a dark field.
- **Do** use `--control` (`muted` on paper) for form and chip borders.
- **Do** separate list items with 1px `--rule` lines.
- **Do** keep display type at 96px or less outside the home hero name.
- **Do** keep pages usable without JavaScript and honour `prefers-reduced-motion`.
- **Do** keep text and controls at WCAG 2.2 AA.

### Don't:

- **Don't** use `line` as the border of a control.
- **Don't** add shadows, gradients or glass to page content.
- **Don't** add a marquee, rotating phrase, count-up statistics, carousel or stacked closing calls to action.
- **Don't** put a small label above a heading, or number sections 01 to 04.
- **Don't** use the Axentra logo as the wordmark.
- **Don't** add a dark theme; light only is a choice.
- **Don't** add scroll-triggered animation.
