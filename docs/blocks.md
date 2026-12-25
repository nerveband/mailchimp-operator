# Design document and block types

A flat map `id → {id, type, uniqueId, parent, children?, properties}`.
Tree: `ROOT → WRAPPER → ROW → section or column → content blocks`.

| Type | Main properties | Add tested |
| --- | --- | --- |
| TEXT | `text` (ProseMirror JSON: paragraphs, text, hard_break; marks strong, link, fontSize, fontFamily, textColor, highlight) | yes |
| BUTTON | `text` `{type:"button", content:[...]}`, `href`, colors | yes |
| IMAGE | `src`, `alt`, `href`, `actualWidth/Height` (file), `width` (shown) | yes |
| DIVIDER | line style | yes |
| SPACER | `height` | yes |
| CODE | `rawHtml` | yes |
| SOCIAL_FOLLOW, EMAIL_VIDEO, survey, product, apps | not supported for adding | no |

Spacing is `blockPadding {top,bottom,left,right}`.

## Editor actions used

`UPDATE_BLOCK_PROPERTIES {id, properties}` · `ADD_BLOCK {block:{type,properties}, targetBlock, shouldAddAfter, shouldAddToNewColumn}` ·
`MOVE_BLOCK {sourceId, targetId, insertBefore, shouldAddToNewColumn}` · `REMOVE_BLOCK {block}`

Also present, untested: `ADD_BLOCK_TO_CONTAINER`, `DUPLICATE_BLOCK`, `MOVE_BLOCK_IN_ARRAY`,
`UPDATE_GLOBAL_PROPERTIES` (email-wide styles), `UNDO`, `REDO`. Columns and sections cannot be added by this tool.
