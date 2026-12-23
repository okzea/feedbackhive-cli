import { execFile } from "node:child_process"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { CliError } from "./errors"

// `fbh notes import-call` turns a call transcript into a project note. The
// input is either Markdown or the JSON object a call recorder hands to its
// after-save command (for DicTray: { version, markdown, startedAt, ... }).

export const DEFAULT_CALL_NOTES_FOLDER = "Calls"
const MAX_NOTE_TITLE_LENGTH = 200
const MAX_RECENT_PROJECTS = 5
export const KEEP_LOCAL_LABEL = "Don't post, keep on this Mac"

export type CallInput = {
  markdown: string
  title: string
  // Where the recorder saved the transcript, when it says so.
  transcriptPath?: string
}

export type RevealFile = (filePath: string) => Promise<void>

export type PickerProject = {
  id: string
  title: string
}

export type ChooseFromList = (
  items: string[],
  options: { defaultItem?: string; prompt: string; title: string }
) => Promise<string | null>

export function parseCallInput(raw: string): CallInput {
  const text = raw.trim()
  if (!text) {
    throw new CliError("The call transcript is empty.")
  }

  let markdown = text
  let transcriptPath: string | undefined
  if (text.startsWith("{")) {
    let payload: Record<string, unknown>
    try {
      payload = JSON.parse(text) as Record<string, unknown>
    } catch {
      throw new CliError("The call input looks like JSON but does not parse.")
    }
    if (typeof payload.markdown !== "string" || !payload.markdown.trim()) {
      throw new CliError("The call JSON has no markdown field.")
    }
    markdown = payload.markdown.trim()
    if (typeof payload.transcriptPath === "string" && payload.transcriptPath) {
      transcriptPath = payload.transcriptPath
    }
  }

  return {
    markdown,
    title: titleFromMarkdown(markdown),
    ...(transcriptPath ? { transcriptPath } : {}),
  }
}

export function titleFromMarkdown(markdown: string): string {
  const heading = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim()
  return (heading || "Call notes").slice(0, MAX_NOTE_TITLE_LENGTH)
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function renderInline(value: string): string {
  return escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])_(.+?)_(?=$|[\s).,;:!?])/g, "$1<em>$2</em>")
}

// Covers what a call transcript uses: headings, bold, italics and
// paragraphs. The first H1 is dropped: it becomes the note title.
export function callMarkdownToHtml(markdown: string): string {
  const blocks = markdown.replace(/\r\n/g, "\n").split(/\n{2,}/)
  let titleDropped = false
  const html: string[] = []

  for (const block of blocks) {
    const text = block.trim()
    if (!text) continue

    const heading = text.match(/^(#{1,6})\s+(.+)$/)
    if (heading && !text.includes("\n")) {
      if (heading[1].length === 1 && !titleDropped) {
        titleDropped = true
        continue
      }
      const level = Math.min(heading[1].length + 1, 3)
      html.push(`<h${level}>${renderInline(heading[2].trim())}</h${level}>`)
      continue
    }

    html.push(`<p>${text.split("\n").map(renderInline).join("<br>")}</p>`)
  }

  return html.join("")
}

// Recent picks come first, then the other projects by title. The picker
// returns a label, so labels must be unique: duplicate titles get their ID,
// and if that still collides with another title, every label does. Titles
// are trimmed first, so "Alpha" and "Alpha " count as duplicates rather than
// as two labels a dialog would show the same.
export function buildPickerItems(
  rawProjects: PickerProject[],
  recentIds: string[]
): Array<{ id: string; label: string }> {
  const projects = rawProjects.map((project) => ({
    ...project,
    title: project.title.trim(),
  }))
  const counts = new Map<string, number>()
  for (const project of projects) {
    counts.set(project.title, (counts.get(project.title) ?? 0) + 1)
  }
  const label = (project: PickerProject) =>
    (counts.get(project.title) ?? 0) > 1
      ? `${project.title} (${project.id})`
      : project.title || project.id

  const byId = new Map(projects.map((project) => [project.id, project]))
  const recent = recentIds
    .map((id) => byId.get(id))
    .filter((project): project is PickerProject => Boolean(project))
  const recentSet = new Set(recent.map((project) => project.id))
  const rest = projects
    .filter((project) => !recentSet.has(project.id))
    .sort((a, b) => a.title.localeCompare(b.title))

  const ordered = [...recent, ...rest]
  const labels = ordered.map(label)
  const unique = new Set(labels).size === labels.length
  return ordered.map((project, index) => ({
    id: project.id,
    label: unique ? labels[index] : `${project.title} (${project.id})`,
  }))
}

export function recentProjectsPath(configPath: string): string {
  return path.join(path.dirname(configPath), "call-notes.json")
}

export async function readRecentProjectIds(filePath: string): Promise<string[]> {
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as {
      recentProjectIds?: unknown
    }
    return Array.isArray(parsed.recentProjectIds)
      ? parsed.recentProjectIds.filter(
          (id): id is string => typeof id === "string"
        )
      : []
  } catch {
    return []
  }
}

export async function rememberRecentProject(
  filePath: string,
  projectId: string
): Promise<void> {
  const current = await readRecentProjectIds(filePath)
  const next = [projectId, ...current.filter((id) => id !== projectId)].slice(
    0,
    MAX_RECENT_PROJECTS
  )
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(
    filePath,
    `${JSON.stringify({ recentProjectIds: next }, null, 2)}\n`,
    "utf8"
  )
}

// The list and default are passed as arguments, never spliced into the
// script, so project titles need no quoting.
const CHOOSE_FROM_LIST_SCRIPT = `
on run argv
  set dialogTitle to item 1 of argv
  set dialogPrompt to item 2 of argv
  set defaultItem to item 3 of argv
  set choices to items 4 thru -1 of argv
  activate
  set picked to choose from list choices with title dialogTitle with prompt dialogPrompt default items {defaultItem}
  if picked is false then return ""
  return item 1 of picked
end run
`

// Reveals rather than opens: the path comes from the input, and revealing
// never runs anything.
export const revealFileMacOs: RevealFile = (filePath) =>
  new Promise((resolve, reject) => {
    execFile("/usr/bin/open", ["-R", filePath], (error) =>
      error ? reject(error) : resolve()
    )
  })

export const chooseFromListMacOs: ChooseFromList = (items, options) => {
  if (process.platform !== "darwin") {
    return Promise.reject(
      new CliError(
        "Pass a project ID or URL: the project picker only works on macOS."
      )
    )
  }
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/osascript",
      [
        "-e",
        CHOOSE_FROM_LIST_SCRIPT,
        options.title,
        options.prompt,
        options.defaultItem ?? items[0] ?? "",
        ...items,
      ],
      { timeout: 10 * 60 * 1000 },
      (error, stdout) => {
        if (error) {
          reject(new CliError(`The project picker failed: ${error.message}`))
          return
        }
        // Only the line break osascript adds; labels have no outer spaces.
        const picked = String(stdout).replace(/\r?\n$/, "")
        resolve(picked || null)
      }
    )
  })
}
