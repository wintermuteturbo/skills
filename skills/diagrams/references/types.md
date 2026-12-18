# Types

Pick the type from the question the diagram answers. One diagram, one question.

| The question | Type | First line of the block | `render.mjs` draws it |
| --- | --- | --- | --- |
| What are the parts, what is inside what, and how do they connect, when where each part sits helps the reader? A system or block diagram, or a recreation of a picture | Block diagram with the three kinds of box | `block-beta` | Yes, with the placement you write and no package needed |
| What are the parts and how do they connect, when any tidy layout will do? | Flowchart with the three kinds of box | `flowchart LR` | Yes |
| What happens in which order, with branches or loops? | Flowchart | `flowchart TD` | Yes |
| Who sends what to whom, over time? | Sequence diagram | `sequenceDiagram` | Yes |
| Which states can a thing be in, and what moves it between them? | State diagram | `stateDiagram-v2` | Yes |
| Which records exist and how do they relate? | Entity-relationship diagram | `erDiagram` | Yes |
| Which classes exist and how do they relate? | Class diagram | `classDiagram` | Yes |

Some content looks like a diagram and is not one:

| The content is | Use |
| --- | --- |
| Steps in a fixed order with no branch | A numbered list |
| Items compared on the same points | A table |
| Parents and children with no cross links | An indented list or a directory tree |
| A reason, a trade-off or a caveat | Prose |

Mermaid has more types, such as Gantt charts, timelines and mind maps. They draw wherever standard Mermaid runs, and the render script cannot draw them: deliver the block alone.

## One zoom level

A parts diagram shows one level and never mixes them:

- systems and the people who use them, or
- the deployable parts inside one system, or
- the components inside one part.

A reader who needs two levels gets two diagrams: the overview first, then the detail.

## Direction

- Many boxes side by side at one level: left to right, `flowchart LR`.
- A deep chain of steps: top down, `flowchart TD`.
- A chain that `render.mjs` says is over 1,000 pixels wide: top down, so the picture fits a doc column.
- A large diagram going to Confluence: top down. A left-to-right flowchart of nine boxes drew its text too small to read in the page column.

Keep the one direction through the whole diagram. An arrow that runs back against it should be a real loop in the system.

## Size

| Type | Size guide | Reported by `check.py` |
| --- | --- | --- |
| Flowchart | 9 boxes and 12 arrows | As a note, never as a finding |
| Block diagram | None: placement keeps a larger one readable. Keep it under about 1,000 pixels wide | The render script prints its size and how much of it the boxes cover |
| Every other type | None tested yet | No |

The guide is not a limit. Over it, a new diagram usually reads better split by question or by zoom level. A diagram the reader needs whole, and every recreation of an existing picture, keeps its size: turn it top down and group its boxes instead. For the types without a guide, apply the remove test, and split when one question has become two.
