# Assets

An asset is a whole file a site copies next to its pages and links, rather than a block written into them. A site takes assets in groups, `fonts`, `stage` and `chat`, by naming them in its `design.config.json`; which file belongs to which group is [lib/groups.mjs](../../lib/groups.mjs). Each section says what the asset is for and draws it. What it must do, and why, is in the file's own header comment.

## Stage

The drawing a model page, and any page that names a data block, puts at its center, with one card beside it: one focused node and what surrounds it, not the whole graph. Expand moves the same stage into the [modal](#modal). Source: [assets/stage.css](../../assets/stage.css) for the look, [assets/stage.js](../../assets/stage.js) for the drawing and what it shows around the focus; what a page brings for it to sit on is the [stage contract](blocks.md#stage-contract).

```text
Desk
┌─────────────────────────────────────────────────────────────────────────────────┐
│ model › processes › delivery     was-name [⇤ ◀ 01/03 ▶] will-name     [Expand]  │  ← .stagehead: path, .history, .expand
├───────────────────────────────────────────────┬─┬───────────────────────────────┤
│  ┄┄ sources ┄┄   ○   ○                        │ │ Title                         │
│                                               │ │ tagline                       │
│  root                                         │║│ prose                         │  ← the card
│   └ ancestor                ┌ child           │ │ fields · references           │
│      └ ● focus ─────────────┼ child           │ │                               │
│                             └ child           │ │                               │
│  ┄┄ targets ┄┄   ○   ○   ○                    │ │ repo @ commit        path     │
└───────────────────────────────────────────────┴─┴───────────────────────────────┘
                   the canvas                    handle          the details

Phone, below the breakpoint
┌──────────────────────────────┐
│ path · history · Expand      │
├──────────────────────────────┤
│ the canvas                   │
├──────────────────────────────┤
│ the card                     │
└──────────────────────────────┘
```

The stage's file also draws the timeline's ledger, a row per experience with its card opening under it, under the ledger's own comment.

Where a browser draws a scrollbar at all times, as one on Windows does, the card's is `--dim` on no track, so a dark card never carries the browser's pale bar.

## Card

One entity rendered into a body and a foot, the same wherever it appears: beside the stage, under a ledger row, in a seat's drawer, in the surfaces panel. It knows no page; what it cannot read off the entity it takes from its caller. Source: [assets/card.js](../../assets/card.js), whose header lists its calls.

```text
┌──────────────────────────────────────────┐
│ Title                                    │
│ The tagline                              │
│ Prose.                                   │
│ Field     value · reference › · link ↗   │  ← a reference walks the model, a link leaves it
│ Skills    ▸ Category (n)   chip ■■□      │  ← a level's marks on a chip
├──────────────────────────────────────────┤
│ repo @ commit                  file path │  ← the foot, mono
└──────────────────────────────────────────┘
```

## Modal

The family's one modal: everything a page opens over itself opens here, the graph and a picture's full screen alike. No page links it; the stage and the chat fetch it on first use. Source: [assets/modal.css](../../assets/modal.css), [assets/modal.js](../../assets/modal.js).

```text
 ░░░░░░░░░░░░░░░░░░░ the page, dimmed ░░░░░░░░░░░░░░░░░░░░
 ░ ┌──────────────────────────────────────────────────┐ ░
 ░ │ title                     [controls]         ×   │ ░  ← .rbmodal-head: .rbmodal-title, .rbmodal-controls, ×
 ░ ├──────────────────────────────────────────────────┤ ░
 ░ │                                                  │ ░
 ░ │   the graph, or a picture                        │ ░  ← the body
 ░ │                                                  │ ░
 ░ └──────────────────────────────────────────────────┘ ░
 ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
```

## Chat

A button at the foot of a page and the terminal it opens over the site's chat service, a card on a desk and a sheet on a phone. A deck shows the button on a desk and not on a phone, where its transport takes the bottom edge ([Decks](decks.md#transport)). The endpoint and the model page are named on the script's own tag. Where the tag names more than one chat host, `data-chat-backends`, the command line's `/backend` lets the reader choose which answers, the keys line names the choice and the browser keeps it. Source: [assets/chat.css](../../assets/chat.css), [assets/chat.js](../../assets/chat.js), whose header gives the tag.

A scrollbar inside the panel is the terminal's too: `--t-dim` on no track, set once on the panel and inherited by the log, a wide table, a picture's box and the input. It shows where a browser draws a scrollbar at all times, as one on Windows does, and would otherwise paint its own pale bar down a dark panel.

A fresh conversation opens on the intro, and its notice is the one line there that is not a menu: it carries a rail in `--t-part` ([Tokens](tokens.md#token-families)) and opens, in the panel's ink, with the sentence that an AI answers and not a person, which the EU AI Act asks a chat to say before the first message; where the message goes and the privacy page follow in the dim of a comment. The sentences are the widget's own in both languages, in `chat.js`.

An address can ask for the chat, so a post can send its reader to the panel or to one answer: `?chat=open` opens the panel, and `?ask=` opens it with a question waiting, with `?chat=open` or without it. The page reads either once and takes it out of the address, so a reload or a shared address does not ask again. Nothing is sent on arrival, as the intro's notice says: the question waits in `.rbchat-ask`, a card right after the intro's prompt line, where a typed question would stand, or at the end of the log where the tab already holds a conversation, and Send hands it to the chat as if typed, Edit puts it in the input and Discard drops it. On a desk Send takes the focus, so Enter sends; on a touch screen nothing is focused, so no keyboard rises over the page. The question is trimmed and set as text, never as markup, and one that is empty, too long for a message or not decodable opens the panel without a card.

A picture is drawn under its answer by Mermaid, and a picture of a flow that comes with its file by the flow viewer ([Libraries](#libraries)), fetched only when the first such picture arrives: its lanes as strips in the tokens' colors, fitted to the log's width and held still, each element the host names a link into the model, the pool and each lane over its name alone, the library's logo where it places it with a light plate behind it on a dark page, a link under the hand that opens the library's notice over the column and over Expand's dialog alike, and a link under it, Save the file, which saves the file as it came. Where the model marks an end a success, the shortest way from the flow's start to it is drawn in the terminal's green (`--t-good`) as a 3px line with green arrowheads, the tasks and gateways on it with green borders and the events and calls on it in green at their own border width, in the column and in the dialog alike; the dialog's head carries a switch, Success path, and the key `s` does the same, and the choice is kept in local storage under `chat-success`, beside `chat-size`, so the next flow, page and visit open as the visitor left it, and the column follows it. A flow drawn from its Mermaid source, or one whose answer names no path, shows none and has no switch. Expand opens a flow in a viewer of its own with the library's zoom and pan, a finger's drag and a pinch on a touch screen and the keys -, + and 0, and without the modal's zoom controls. A flow the viewer cannot draw is drawn from its Mermaid source, as any picture is.

Where the chat service checks its answers, a claim the evidence does not carry is marked once the answer has finished, and only where its probability passes the threshold the service sends: a dotted underline, `--t-part` for a claim carried in part and `--t-bad` for the rest. Hover or keyboard focus shows its note in the panel's own tooltip box, the one under the header's buttons, with a name and one line; a tap does not, and on a phone the line under the answer says how many statements are not fully backed. With no threshold nothing is marked.

```text
Desk                                            Phone
                ┌───────────────────────────┐   ┌──────────────────────────┐
                │ chat · blust.ch   [+]  ×  │   │ chat · blust.ch  [+]  ×  │  ← .rbchat-head
                ├───────────────────────────┤   ├──────────────────────────┤
                │ ▣ the site's lockup       │   │ ▣ the site's lockup      │  ← .rbchat-intro, kept at the
                │ Hello. I answer from …    │   │ Hello. I answer from …   │    top of the log
                │ ┃ An AI answers here,     │   │ ┃ An AI answers here,    │  ← .rbchat-notice: the amber
                │ ┃ not a person. Your …    │   │ ┃ not a person. …        │    rail, the sentence in ink,
                │ 1 Show me the meta-model  │   │ 1 Show me the meta-model │    the rest dim; then the menus
                │ > the visitor's question  │   │ > question               │
                │                           │   │                          │  ← .rbchat-log
                │ The answer, drawn whole:  │   │ The answer …             │
                │ prose, lists, tables,     │   │ a claim not backed       │
                │ a claim not backed        │   │ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄       │  ← .rbchat-claim
                │ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄        │   │                          │
                │ ┌─────────────────────┐   │   │                          │
                │ │ Contradicted  The   │   │   │                          │  ← .rbchat-note,
                │ │ model's pages say … │   │   │                          │    never on a phone
                │ └─────────────────────┘   │   │                          │
                │ a picture [⤢]             │   │                          │
                │ Save the file             │   │                          │  ← .rbchat-diagram-file, under a flow
                │ 1 statement here isn't …  │   │ 1 statement here isn't … │  ← .rbchat-claims
                │ sources · next questions  │   │                          │
                │ ┎───────────────────────┐ │   │                          │
                │ ┃ The link you opened … │ │   │                          │  ← .rbchat-ask: a link's question,
                │ ┃ > the link's question │ │   │                          │    on a phone too
                │ ┃ [Send ⏎] Edit Discard │ │   │                          │
                │ ┖───────────────────────┘ │   │                          │
                ├───────────────────────────┤   ├──────────────────────────┤
                │ > Ask about the model…    │   │ > Ask about the model…   │  ← .rbchat-form
                └───────────────────────────┘   └──────────────────────────┘
                                   ( ● Chat )     a sheet, full width
                                        ↑ .rbchat-open, fixed at the foot
```

## Fonts

The three faces, self-hosted, each with its license beside it. What each face sets is on [Tokens](tokens.md#faces). Source: [assets/fonts/](../../assets/fonts/).

## Libraries

Vendored, never fetched from a CDN, each with its license beside it. d3 draws the stage and ships in the `stage` group: [assets/d3.v7.min.js](../../assets/d3.v7.min.js). Mermaid draws a picture under a chat answer and is fetched only when the first picture arrives: [assets/mermaid.min.js](../../assets/mermaid.min.js). The chat inlines GitHub's Octicon mark, whose notice is [assets/octicons.LICENSE.txt](../../assets/octicons.LICENSE.txt). The flow viewer, bpmn-js, is the viewer for a picture that carries a flow's file and ships in the `chat` group under names of our own, its script and its two stylesheets unmodified, since its license asks that the logo it places in every picture stays unchanged and fully visible: [assets/flow-viewer.min.js](../../assets/flow-viewer.min.js), [assets/flow-viewer.css](../../assets/flow-viewer.css) and [assets/flow-viewer-diagram.css](../../assets/flow-viewer-diagram.css).
