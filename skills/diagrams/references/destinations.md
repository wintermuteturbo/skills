# Destinations

What to deliver depends on whether the destination draws Mermaid itself. The source goes everywhere; a picture goes only where nothing draws the source.

| Destination | People see | Agents read | Deliver |
| --- | --- | --- | --- |
| Markdown in a repository: a README, a doc | The picture | The source under the picture | The SVG as an image, `![title](diagrams/name.svg)`, with the title as its caption and the key after it, then the Mermaid source in a collapsed `<details>` block |
| A pull request, an issue or a comment, where no file can be added | The block, drawn by GitHub | The block | The Mermaid block in a `mermaid` code fence, then the key |
| Confluence | An image | The source, in a collapsed block at the end of the page | The SVG as an image with the title as its caption and a one-sentence description as its alt text, then the key. A picture wider than the 760-pixel column goes in at its own width with the wide layout. At the end of the page, a collapsed block titled "Diagram source (Mermaid)" holds one line on how the picture is made and the source in a `mermaid` code block. People see one closed line; an agent reading the page gets the whole source. This is the default, with or without a Mermaid app |
| Confluence, small flowchart, with a Mermaid app | The app's drawing | The source under the drawing | Never for a block diagram, which it draws without group titles. Otherwise only when no picture can be rendered, or the owner asks for it: the app's macro, then the key, then the source in a collapsed block. Tested with the Forge app "Mermaid diagram": it draws the `mermaid` code block placed under it, so editing that block redraws the drawing. It draws in a frame of fixed width in its own look, and a 19-box diagram came out tall with small text |
| Claude artifact doc | The block as the doc draws it, or the doc tool's own diagram | The doc text | The Mermaid block, or the doc tool's diagram when it has one |
| Claude desktop app's Markdown preview | A Mermaid block is drawn in the app's dark theme: the header's `config` (theme, colours, ELK layout) is dropped, the title and the classes are kept, and HTML tags other than `<br>` show as text | The block | As for Markdown in a repository: the picture, then the source collapsed |
| Chat or a terminal | The block as text | The block | The Mermaid block in a code fence. For a reader who cannot draw it, add the text drawing from `render.mjs --ascii` |
| Anything that draws neither Mermaid nor images | Text | Text | A table or a list in place of the diagram |

A Markdown file gets the picture because viewers draw a Mermaid block each in their own way. Checked on 2026-12-01, the same two blocks came out in two different looks in two Markdown viewers, and in dark mode one of them drew the title dark on a dark page. The SVG carries its own white background, so it looks the same everywhere.

## Rules for a picture

- **The SVG is made, never edited.** Change the source and run `node scripts/render.mjs` again, in the same change: a picture older than its source is wrong.
- **Keep it under about 1,000 pixels wide.** A Markdown column is about 900 pixels, so a wider picture shrinks its text. `render.mjs` warns; turn a long left-to-right chain top down, or shorten the arrow labels.
- **The source travels with the picture.** Under the image, in a collapsed block, or as a `.mmd` file beside the `.svg` with the same name. The SVG holds it too, in `<metadata id="mermaid-source">`, so a downloaded or forwarded file still carries the diagram as text. Viewers draw nothing from it, and it does not replace the source on the page: a page reader such as the Confluence page API gives an image only as its file name.
- **The caption is the title.** The render script prints it. Use it as the alt text too.
- **The key and any exact value stay in the text.** A reader who gets only the text must lose nothing a reader of the picture has.

## Not yet checked

These were unknown when this version was written. Where you can look at the result in the destination, do, and tell the user what you saw.

| Destination | Unknown | If it goes wrong |
| --- | --- | --- |
| GitHub | Which Mermaid version it runs, and whether that version has the ELK layout | The diagram should still draw, with slanted arrows. If it does not draw at all, remove the `layout: elk` line first |
| GitHub | How the house colours look in dark mode | Report it; do not change the colours for one diagram |
| GitHub and Confluence | Whether the SVG shows correctly as an image. It uses CSS variables and `color-mix()`; a browser drew it correctly, and one image converter drew black boxes | Deliver the Mermaid block alone and say why |
| Confluence | Whether other Mermaid apps read the code block under them as the "Mermaid diagram" app does | Paste the source into the macro by hand |
| Claude artifact docs | How they draw a Mermaid block | Use the doc tool's own diagram |

## Checked in Confluence

On 2026-12-18, on one Confluence Cloud site with the Forge app "Mermaid diagram":

- The app drew a macro created through the page API, with no source pasted into it, from the `mermaid` code block placed under it. A change to that block through the API redrew the picture.
- It kept the house header and classes: ELK layout, house colours, groups and nested groups.
- Through the API the macro reads only as "Mermaid diagram", and an image only as its file name. An agent reading the page gets the diagram only from the code block, so the block always goes on the page.
- `click` lines gave no tooltip on hover. A box with a link opened the linked page inside the app's viewer, which then hung. Leave `click` lines out.

Putting the SVG on a page, checked the same day: upload it as an attachment of the page (with the Atlassian connector, `createConfluenceAttachment` gives a one-off upload command to run in the shell), then add it as a media node with the attachment's file id, the page's collection `contentId-<page id>`, the picture's width and height, and `data-layout="wide"` when it is wider than 760 pixels. Confluence showed the SVG with the house colours on a white ground in both the light and the dark page theme.

Keeping the source for agents, checked on 2026-12-18: the page API returns a collapsed block's code block in full, in HTML and in Markdown, while the picture reads only as its caption. Confluence has no way to hide text from people and show it to agents; a collapsed block at the end of the page is the nearest, at one closed line. Alt text is read aloud by screen readers, so it gets a one-sentence description, never the source.

