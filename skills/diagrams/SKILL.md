---
name: diagrams
description: Draw software diagrams as Mermaid text in one house style, and render an SVG picture from the same text where a destination cannot draw Mermaid. Use whenever the user asks for a diagram, a flowchart, an architecture or system picture, a sequence or state diagram, a system block diagram, asks to make an existing diagram clearer, tidier, more compact or better looking, or asks to turn a diagram picture (a PNG, a screenshot, a whiteboard) into Mermaid, in a doc, a README, a pull request, Confluence or chat, even if nobody says "Mermaid". Gives a house style (three kinds of box, labelled arrows), placement rules so people can read the picture at a glance, block diagrams whose boxes you place yourself, a way to recreate an existing picture box for box and place for place, a check script and a render script.
license: MIT OR Apache-2.0
compatibility: The check script needs Python 3. The render script needs Node 18 or later; it draws block diagrams on its own and other types with the npm package beautiful-mermaid. Without them the skill still works and delivers the Mermaid block alone.
---

# Diagrams

Write each diagram once, as Mermaid text in the house style. People look at the picture drawn from that text, and agents read the text itself.

A diagram kept as an image is redrawn by hand every time the system changes, and an agent gets nothing from it but its alt text. A Mermaid block is cheap to write and to change, and one script turns it into an SVG picture that looks the same in every viewer. So there is one thing to maintain, and the picture is redrawn from it by the script, never by hand.

## Glossary

Use these terms exactly, in your planning and when you discuss the diagram with the user.

**Source**: the Mermaid block. It is the only thing you maintain.

**Picture**: anything drawn from the source: GitHub's drawing of the block, or an SVG file. A picture is never edited by hand and never delivered without its source.

**House style**: the header in [assets/house-theme.yaml](assets/house-theme.yaml) plus the three kinds of box. It replaces Mermaid's default look, which no diagram ships in.

**Kind of box**: a **part** of the system being described, a **store** where data rests, or an **external** system someone else runs. Each kind has one look, set out in [references/house-style.md](references/house-style.md).

**Title**: one sentence that states what the diagram shows, the finding and not the topic: "Parts: the three reminder processes meet only in the database", not "Reminder architecture". It opens with the diagram's type.

**Key**: one sentence under the diagram that says what a colour, a shape or a line style means. Write it whenever one of them carries meaning, and only then.

**Remove test**: take out a box, an arrow or a label. If the reader would not miss it, it stays out.

**Size guide**: nine boxes and twelve arrows. Over it, a new diagram is usually easier to read split. It is a guide and never a limit: a diagram that must show the whole picture at once keeps its size.

**Placement**: where each box sits in the picture. People read placement before they read words: what sits side by side belongs together, what is on top comes first. See [Placement](#placement).

**Block diagram**: a Mermaid `block-beta` source, where you place every box yourself in rows, columns and nested blocks. A flowchart is the other choice: there the layout engine places the boxes.

**Recreation**: a Mermaid source written to replace an existing diagram picture. It keeps every box, group and line the picture has, and where each one sits. See [Recreating a picture](#recreating-a-picture).

**Glossary excerpt**: a short table under the diagram with the names a reader needs to read it, linked to the full glossary. See [Names the reader may not know](#names-the-reader-may-not-know).

**Destination**: where the diagram will be read: GitHub Markdown, Confluence, a Claude artifact doc, a chat.

## The steps

1. **Question.** Write down the one question the diagram answers, then pick the type with [references/types.md](references/types.md). One diagram answers one question at one zoom level. What the parts are and how a request flows through them are two diagrams.

2. **Source.** Copy the header from [assets/house-theme.yaml](assets/house-theme.yaml) and write the title. Then write the boxes and arrows:
   - Name each box as the code names it, and give it its kind.
   - Label every arrow with a verb phrase that reads in the arrow's direction: "publishes order.created to". "Uses" says nothing.
   - Keep one direction of flow, and group boxes that belong together.
   - When the reader must follow the arrows in order, type the number into each label: "1. claims due jobs".
   - Draw arrows that stay inside the system solid, and arrows that leave it dashed.

3. **Check.** Run `python3 scripts/check.py <file>` on the `.mmd` file or on the Markdown file that holds the block. It reports arrows without a label, a missing title or header, and boxes without a class. Fix what it reports. It also counts boxes and arrows, and notes a flowchart over the size guide; that note is advice, not something to fix.

4. **Remove.** Apply the remove test to every box, arrow and label; skip this step for a recreation. A new diagram still over the size guide is usually split: an overview, then one diagram per part that needs detail. Keep it whole when the reader needs everything at once, and turn it top down so it fits the page column. Never shrink the text to make it fit. When the boxes fit but the arrows tell several stories, keep the one diagram and add a phase view for each story: the same block with that phase's arrows highlighted and the others greyed, as [references/house-style.md](references/house-style.md) shows.

5. **Render and look.** Run `node scripts/render.mjs <file>` to draw the SVG, then look at it at the size the reader will see it. For a quick look at the structure, `node scripts/render.mjs <file> --ascii` prints a rough text drawing. For a block diagram the script also prints the picture's size and how much of it the boxes cover; under 30% means empty space to remove. Check the picture against [Placement](#placement). Arrows that cross, labels that sit on each other, empty space and boxes far from their neighbours are fixed in the source: move boxes, regroup, or change the type. Never fix them in the picture.

6. **Place.** Follow [references/destinations.md](references/destinations.md) for the destination. Wherever it goes, the diagram carries its title, its key when it needs one, and its source with every picture, so an agent reading the page gets everything the picture shows. The SVG also holds its own source, so an agent that gets only the file loses nothing.

Finish with a short report: where the diagram is, how many boxes and arrows it has, what the check said, whether it is a recreation, and whether you looked at a drawn picture, a text drawing or nothing. Say so plainly when no picture was rendered.

```mermaid
---
title: "Flow: one Mermaid block becomes every picture"
config:
  layout: elk
  look: classic
  theme: base
  themeVariables:
    fontSize: "14px"
    primaryColor: "#ffffff"
    primaryTextColor: "#1f2328"
    primaryBorderColor: "#8c959f"
    lineColor: "#6e7781"
    edgeLabelBackground: "#ffffff"
    clusterBkg: "#ffffff"
    clusterBorder: "#8c959f"
    titleColor: "#1f2328"
  flowchart:
    curve: linear
    nodeSpacing: 36
    rankSpacing: 96
    padding: 14
---
flowchart LR
    W("writer"):::part
    S[("Mermaid block<br>the source")]:::store
    C("check.py"):::part
    R("render.mjs"):::part
    G("GitHub"):::external
    P("SVG picture"):::part
    A("agent"):::external

    W -->|writes and edits| S
    C -->|counts boxes and arrows in| S
    R -->|reads| S
    R -->|draws| P
    S -.->|is drawn by| G
    S -.->|is read as text by| A

    classDef part fill:#ddf4ff,stroke:#0969da,stroke-width:1.5px,color:#1f2328
    classDef store fill:#fbefff,stroke:#8250df,stroke-width:2px,color:#1f2328
    classDef external fill:#f6f8fa,stroke:#8c959f,stroke-width:1.25px,color:#1f2328
    classDef focus fill:#dafbe1,stroke:#1a7f37,stroke-width:2px,color:#1f2328
```

The cylinder is the source, grey boxes are readers outside the skill, and dashed arrows leave it. Everything a reader sees starts from the one block the writer edits.

## Placement

A diagram is for people first, and people read where boxes sit before they read what boxes say. A picture with the right boxes in the wrong places is hard to read; one that is mostly empty space shrinks its text for nothing.

**Choose who places the boxes.**

- A **flowchart** lets the layout engine place them. Use it for flows, chains and sequences of steps, where the order of the arrows decides the layout and the engine does it well.
- A **block diagram** (`block-beta`) lets you place them: rows, columns, a box spanning several columns, blocks inside blocks. Use it for a system or block diagram, for a recreation, and whenever two groups must sit side by side: a layout engine stacks groups that a line joins. The render script draws block diagrams in the house style; [references/house-style.md](references/house-style.md) shows how to write one.

**Place for the reader.**

- **Neighbours that talk sit next to each other**, so their line is short and straight and needs no bend.
- **What contains or serves the rest goes on top or on the left**, and the eye moves one way only, top to bottom and left to right.
- **Things of one kind share a row or a column and one size**: the six sensors on one bus, the three workers behind one queue.
- **No empty cells and no holes.** A tall box beside short ones gets them stacked in a column next to it; a box spanning columns it does not need leaves a hole.
- **Keep the page's shape.** Near square or a little wider than tall, and at most about 1000 pixels wide, so a page column does not shrink the text.

## Recreating a picture

When the user asks to turn an existing diagram picture into Mermaid, the picture's owner has already chosen what it shows. The job is to keep it and make it text, not to redesign it.

- **Keep everything.** Every box, group, line and line of box text in the picture goes into the source. No remove test and no split, unless the owner asks for one. A group drawn inside a group becomes a block inside a block.
- **Keep the placement.** Write the recreation as a block diagram and copy the picture's grid: read it as rows and columns, give a box that is wider than its neighbours a span, and turn a box that is as tall as two of its neighbours into a column of its own beside a block with no title that stacks those two. What sits inside a box in the picture is a block inside a block. Use a flowchart only when the picture is itself a flow.
- **Keep the words.** Box names and the facts under them stay as the picture writes them, so a box may hold more lines than the usual two.
- **Label the lines from the page.** A picture often draws lines with no label. Take each label from the page around the picture, such as a table of links. Where nothing says what a line carries, write the plainest true label and list it as a question for the owner. Never invent one.
- **Change only the look.** The house classes replace the picture's colours; its own legend becomes the key sentence, and its own title stays the title.
- **Make a proposal look final.** When the recreation goes on a copy of the owner's page to propose it, the copy reads as the page would after the change: the new picture where the old one was, the source collapsed at the end, and no notes about the experiment, no column saying what is new, no old picture to compare. The owner compares it with their own page. Anything you want them to know goes in the message that asks them.

Pass `check.py` the source as for any diagram. Its size note does not apply to a recreation.

A recreation is usually large, so render it, look at it at the reader's size, and change the source until it reads as easily as the original. A few rounds is normal.

## Names the reader may not know

A diagram full of acronyms and product names is unreadable without them, and a picture cannot explain itself. Put the names under the diagram, never only in tooltips.

1. **Look for a glossary first.** Search the destination (the Confluence space, the repository's docs) for a glossary page.
2. **When one exists, link it and add an excerpt.** Under the diagram, a short table of the 10 to 15 names a reader needs to read this diagram, each with one line of meaning taken from the glossary, then a link to the full glossary. Do not copy the whole glossary.
3. **Names the glossary lacks go to its owner.** Keep them in the excerpt like the others, with no mark or column saying they are missing: the reader needs the meaning, not its status. Give the user the list to propose to the glossary's owner. Do not edit someone else's glossary without their agreement.
4. **When there is none,** write the short table under the diagram and suggest starting a glossary.

Do not rely on Mermaid `click` tooltips to explain names. Most viewers ignore them, and in a Confluence Mermaid app a linked box opened the page inside the viewer and hung it.

## When the picture cannot be made

A block diagram needs only Node: the render script draws it with `scripts/blocks.mjs`, beside it. Every other type needs the `beautiful-mermaid` package too, and the script installs neither. When it says the package is missing, first see whether npm already holds a copy: `npm install --offline beautiful-mermaid` in a scratch folder installs from npm's cache with no download, and the script finds the package from the folder you run it in. If that fails too, deliver the Mermaid block alone and say that no picture was rendered. Add a dependency to the user's project only when they ask for it.

The render script draws block diagrams, flowcharts, state, sequence, class and entity-relationship diagrams, and XY charts. For any other type the Mermaid block is the deliverable, and a destination that cannot draw Mermaid gets a table or a list instead.

## With reader-first-docs

When the diagram sits in a doc written with the `reader-first-docs` skill, that skill decides whether the doc needs a figure and which shape it has; this one draws it. The sentence after the figure that says what to see in it stays that skill's takeaway, and exact values a reader will act on are repeated in the text.

## Reference files

- [references/house-style.md](references/house-style.md): the header, the three kinds of box, the two kinds of arrow, how to write a block diagram, how to steer a flowchart's layout, and what does not carry over to the SVG. Read it at step 2.
- [references/types.md](references/types.md): which diagram type fits which question, and which types the render script can draw. Read it at step 1.
- [references/destinations.md](references/destinations.md): what to deliver on GitHub, Confluence, a Claude artifact doc and in chat, and what is still unchecked there. Read it at step 6.
- [references/sources.md](references/sources.md): where each rule comes from, and which ones are still candidates. You don't need it to draw.
