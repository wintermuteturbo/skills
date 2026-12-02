# House style

Every diagram has the same look, so a reader learns it once: blue boxes for the parts of the system, a purple cylinder for each store, grey boxes for systems someone else runs, green for the one box a diagram is about, grey lines, and arrows that run at right angles. The look comes from a class on every box, and from a header copied into each diagram.

## The header

Copy [../assets/house-theme.yaml](../assets/house-theme.yaml) to the top of the Mermaid block and replace the title. Change nothing else in it.

| Line | What it does |
| --- | --- |
| `title` | The diagram's title. GitHub draws it above the picture. |
| `layout: elk` | Places boxes in layers and runs arrows at right angles with fewer crossings. A viewer without ELK is expected to draw the default layout instead. |
| `theme: base` and `themeVariables` | Replace Mermaid's default colours with the neutral base, where the viewer keeps the header. |
| `flowchart` | Straight arrow segments and enough room between layers for arrow labels. |

Do not add a `fontFamily`. In our test Mermaid fell back to a serif face when it could not find the font.

## Three kinds of box, and a focus

| Kind | What it is | Write it as | Look |
| --- | --- | --- | --- |
| part | A piece of the system being described | `id("label"):::part` | Blue fill, blue border, rounded |
| store | Where data rests: a database, a queue, a bucket, a cache | `id[("label")]:::store` | Purple cylinder |
| external | A system someone else runs | `id("label"):::external` | Grey fill, grey border |
| focus | The one box the title is about, when there is one; at most one per diagram | `:::focus` in place of its kind's class | Green fill, green border; the box keeps its shape |

Put these four lines at the end of every flowchart and state diagram:

```text
classDef part fill:#ddf4ff,stroke:#0969da,stroke-width:1.5px,color:#1f2328
classDef store fill:#fbefff,stroke:#8250df,stroke-width:2px,color:#1f2328
classDef external fill:#f6f8fa,stroke:#8c959f,stroke-width:1.25px,color:#1f2328
classDef focus fill:#dafbe1,stroke:#1a7f37,stroke-width:2px,color:#1f2328
```

A label has the name the code uses on its first line, and at most one more line, after `<br>`, with the fact a reader needs:

```text
S("scheduler.py<br>cron, every 15 minutes"):::part
```

`<br>` is the only HTML a label may hold. A viewer that draws labels as plain SVG text prints every other tag as text, so `<b>scheduler.py</b>` shows its tags in, for one, the Claude desktop app's Markdown preview. Mermaid's own bold, a Markdown string such as ``"`**scheduler.py**`"``, is no way round it: the render script splits that box in two. `check.py` reports any tag but `<br>`.

Colour never carries meaning alone. A store is also a cylinder, and an external system also says so in its label or in the key.

The look lives in these classes, not in the header. Some viewers drop the header's `config` and draw in their own theme: the Claude desktop app's Markdown preview keeps only the title. A class travels with its box, so every box carries one:

- in a flowchart, the class of its kind;
- in a state diagram, `part` for every state, or `focus` for the one the title is about. Add the four lines and `class A, B part` at the end; the start and end dots take no class.

Sequence, entity-relationship and class diagrams take the header and nothing more, and draw in the viewer's theme. `check.py` reports a box or a state without a class.

## Two kinds of arrow

| Arrow | Write it as | Means |
| --- | --- | --- |
| Solid | `A -->\|stores orders in\| B` | Stays inside the system |
| Dashed | `A -.->\|charges the card through\| B` | Leaves the system, or enters it from outside |

Every arrow has a label: a verb phrase that reads in the arrow's direction.

## Numbered arrows and phase views

When order matters, type the number into the label: `W -->|1. claims due jobs| DB`. Number within one diagram, starting at 1.

A phase view shows one part of a flow without moving anything. Copy the whole block, give it a title that names the phase, and add two lines that grey the arrows outside the phase and highlight the ones in it:

```text
linkStyle 0,3,4 stroke:#d0d7de,color:#8c959f
linkStyle 1,2 stroke:#0969da,stroke-width:2px
```

The numbers count the arrows from 0 in the order the block writes them. Because every view has the same boxes and arrows, the layout engine places them the same way each time, so a reader can flip between views. The first block, with nothing greyed, stays the one diagram an agent needs; phase views are for people following the flow step by step.

## Groups

Put boxes that belong together in a group: `subgraph ours["reminders/ (our code)"]` up to `end`. Group by what the reader already knows, such as a repository, a deployable or a team.

Do not set a `direction` inside a group. In our test with the default layout it made arrows attach to the group's frame.

The header gives a group a white fill and a grey border, as the render script draws it. Add no `style` line to a group: where a viewer drops the header, the group's title keeps the theme's text colour, and a fill set by `style` would hide it on a dark page.

## The key

Mermaid draws no key, and a drawn one took a third of the picture in our test. Write the key as one sentence under the diagram:

> The cylinder is the database, the grey box is the mail provider, which someone else runs, and dashed arrows leave our system.

Say in words what each colour stands for, and name who runs the grey boxes. On a dark page the fills look alike, so the key, not the colour, carries the meaning.

Name only the kinds this diagram uses.

## What the SVG loses

The render script draws with `beautiful-mermaid`. Tested with version 1.1.3:

| In the source | In the SVG | What to do |
| --- | --- | --- |
| The header and its title | Removed; the title becomes the file's `<title>` | Write the title as the caption and the alt text |
| A group | Drawn with its title in a header band; a Mermaid viewer draws the title alone | Nothing |
| Corner radius set in a class | Ignored | Use the rounded shape `( )`, as the table above does |
| The font | The reader's system font | Nothing |
| The grey label colour in a phase view | Labels keep their normal colour; the grey arrows stay grey | Nothing |
| `autonumber` in a sequence diagram | No numbers are drawn | Type the number into each message |
| `rect` in a sequence diagram | Drawn as a frame labelled with the colour | Leave `rect` out |
| `Note over` two participants in a sequence diagram | Dropped, or drawn over one participant | Draw one sequence diagram per phase and name the phase in its title |

## A whole diagram

````markdown
```mermaid
---
title: "Parts: the three reminder processes meet only in the database"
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
    subgraph ours["reminders/ (our code)"]
        S("scheduler.py<br>cron, every 15 minutes"):::part
        W("worker.py<br>any number of workers"):::part
        D("digest.py<br>cron, daily at 07:00 UTC"):::part
    end
    DB[("database<br>shared state")]:::store
    M("mail provider<br>external"):::external

    S -->|inserts reminders and jobs| DB
    W -->|claims due jobs, updates reminders| DB
    D -->|reads dead reminders| DB
    W -.->|sends reminder emails to customers| M
    D -.->|sends the digest to finance| M

    classDef part fill:#ddf4ff,stroke:#0969da,stroke-width:1.5px,color:#1f2328
    classDef store fill:#fbefff,stroke:#8250df,stroke-width:2px,color:#1f2328
    classDef external fill:#f6f8fa,stroke:#8c959f,stroke-width:1.25px,color:#1f2328
    classDef focus fill:#dafbe1,stroke:#1a7f37,stroke-width:2px,color:#1f2328
```

The cylinder is the database, the grey box is the mail provider, which someone else runs, and dashed arrows leave our system.
````
