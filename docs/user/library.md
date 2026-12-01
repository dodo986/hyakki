# Library

The Library holds documents, rules, images and other files you want your agents to work from. Upload a file once and every agent you allow can list it, read it and search it, then cite the exact lines it used.

## Public and private

Each item is either **public** or **private**:

- **Public** items are for any agent you let read the library. Normal threads, and Yokais and workflows on their default setting, can read them.
- **Private** items are for agents you choose. A Yokai or workflow reads them only when you give it private access.

You can change an item's visibility, name, kind and description at any time. A short description helps agents pick the right source before they open it.

Guest links never show the library, public or private.

## How agents use it

Agents read the library through the `hyakki_library` tool:

- **list** shows the items the agent may read, with their descriptions.
- **read** opens an item as numbered lines, page by page, or shows an image.
- **search** finds lines that match a few words across all readable items and returns each match as `name:line`, so answers can cite their sources.

Text, Markdown, code and data files, and Office documents (Word, Excel, PowerPoint, OpenDocument, RTF, EPUB) can be read. PDFs are listed but their text cannot be read yet, so upload a text or Markdown copy if an agent needs one.

## Choose what an agent can read

Normal threads can read the whole library. Yokais and workflows read the public library unless you change it:

- **Yokai**: open the Yokai's settings and set **Library access**.
- **Workflow**: in the workflow canvas, select the start step and set **Library access**. In a workflow file, add `libraryAccess` to the workflow's options, for example `{ version: 1, payload: Schema.Struct({}), libraryAccess: "all" }`.

The choices are **None**, **Public**, **Private**, and **Public and private** (`"none"`, `"public"`, `"private"`, `"all"` in a file). Subagents and delegated tasks never read more than the Yokai or workflow that started them.
