# FeedbackHive CLI

The official command-line interface for [FeedbackHive](https://feedbackhive.app).

## Install

```bash
npm install -g feedbackhive-cli
```

Or for local development:

```bash
npm install
npm run build
npm link
```

After that you can run either command:

```bash
fbh --help
feedbackhive --help
```

## What It Talks To

The web login flow opens your browser, asks you to authorize the CLI, creates a PAT in FeedbackHive, and stores it locally for later commands.

## Authentication

Interactive login:

```bash
fbh auth login
```

Explicit token login:

```bash
fbh auth login --method token --token fhp_xxx
```

Explicit web login:

```bash
fbh auth login --method web
```

Short auth aliases also work:

```bash
fbh login
fbh status
fbh logout
```

## Commands

Projects:

```bash
fbh projects list
fbh projects get <projectId>
fbh projects create --title "Roadmap"
```

Tasks:

```bash
fbh tasks list <projectId> [--group <groupId|uncategorized>]
fbh tasks list "https://feedbackhive.app/en/projects/<projectId>?group=<groupId>"
fbh tasks mine [--limit 50] [--cursor <taskId>]
fbh tasks get <projectId> <taskId>
fbh tasks create <projectId> --title "Ship CLI"
fbh tasks update <projectId> <taskId> --status done
fbh tasks update <projectId> <taskId> --task-group-id <groupId>
fbh tasks update <projectId> <taskId> --clear-task-group
fbh tasks delete <projectId> <taskId>
```

`tasks list` accepts a project page URL in place of `<projectId>`: it takes the
project id from the path and the Tasks sidebar's selected group from the
`group` query param. `--group` overrides that param; `uncategorized` lists tasks
with no group, and `all` (or no group) lists every task.

`tasks mine` lists the open tasks (not done or cancelled) assigned to the
logged-in account across all of its projects, most recently updated first.
With `--json` it returns `{ user: { id, name }, tasks: [...], nextCursor }`,
where each task carries the same fields as `tasks list` plus `projectTitle`;
pass `nextCursor` back with `--cursor` for the next page.

Task detail includes only `commentCount`, not full comment bodies.

Use `--clear-assignee`, `--clear-due-date`, `--clear-task-group`, or
`--clear-price` on `tasks update` to unset those fields.

Task groups:

```bash
fbh task-groups list <projectId>
fbh task-groups create <projectId> --name "Launches"
fbh task-groups update <projectId> <groupId> --name "Directory Listings"
fbh task-groups delete <projectId> <groupId>
```

Deleting a task group detaches any tasks currently assigned to it rather
than deleting them.

Comments:

```bash
fbh comments list <projectId> <taskId>
fbh comments create <projectId> <taskId> --content "<p>Looks good</p>"
```

Notes:

```bash
fbh notes list <projectId>
fbh notes get <projectId> <noteId>
fbh notes create <projectId> --title "Kickoff"
```

Note folders:

```bash
fbh note-folders list <projectId>
fbh note-folders create <projectId> --name "Research"
fbh note-folders update <projectId> <folderId> --name "Archive"
fbh note-folders delete <projectId> <folderId>
```

Deleting a note folder detaches any notes currently in it rather than
deleting them. Attach a note to a folder with
`fbh notes update <projectId> <noteId> --folder-id <folderId>`.

Call transcripts:

```bash
fbh notes import-call --file transcript.md
fbh notes import-call <projectId|projectUrl> --folder "Client calls" < transcript.md
```

`import-call` reads a call transcript as Markdown, or as JSON with a
`markdown` field, from stdin or `--file`. It creates a note titled after the
transcript's first heading, in a "Calls" folder it creates when missing
(`--folder ""` saves outside any folder). Without a project, macOS shows a
project picker with your recent choices first; `--choices <id,id>` limits it
to those projects. **Don't post, keep on this Mac** posts nothing and shows
the transcript in Finder when the input has a `transcriptPath`; cancelling
also posts nothing. It
prints the note's URL, then where it was saved.

It works as [DicTray](https://github.com/okzea/dictray)'s after-save command
for call notes, in DicTray's `dictation-tray-settings.json`:

```json
{ "callNotes": { "afterSave": ["fbh", "notes", "import-call"] } }
```

## Config

By default the CLI stores config at:

```bash
~/.feedbackhive/config.json
```

Resolution order:

1. CLI flags
2. Environment variables
3. Saved config

Environment variables:

```bash
FBH_URL
FBH_TOKEN
FBH_CONFIG
```
