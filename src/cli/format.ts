import type { ResolvedCliConfig } from "./config"
import { CLI_COMMAND_ALIAS, CLI_PRIMARY_COMMAND } from "./constants"

type CommandKind =
  | "auth-login"
  | "auth-logout"
  | "auth-status"
  | "comment-detail"
  | "comments-list"
  | "help"
  | "note-deleted"
  | "note-imported"
  | "note-detail"
  | "note-folder-deleted"
  | "note-folder-detail"
  | "note-folders-list"
  | "notes-list"
  | "project-detail"
  | "projects-list"
  | "task-deleted"
  | "task-detail"
  | "task-group-deleted"
  | "task-group-detail"
  | "task-groups-list"
  | "tasks-list"
  | "tasks-mine"

type CommandResponse = {
  data: Record<string, unknown>
  kind: CommandKind
}

const ANSI_ESCAPE_SEQUENCE_PATTERN =
  /(?:\u001B\][^\u0007\u001B]*(?:\u0007|\u001B\\))|(?:[\u001B\u009B][[\]()#;?]*(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f-\u009f]/g

function truncate(value: string, maxWidth: number): string {
  if (value.length <= maxWidth) return value
  return `${value.slice(0, Math.max(0, maxWidth - 3))}...`
}

function sanitizeCliText(value: string): string {
  return value
    .replace(ANSI_ESCAPE_SEQUENCE_PATTERN, "")
    .replace(CONTROL_CHARACTER_PATTERN, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return "-"

  const renderedValue =
    typeof value === "boolean"
      ? value
        ? "yes"
        : "no"
      : Array.isArray(value)
        ? value.join(", ")
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value)

  return sanitizeCliText(renderedValue)
}

function renderTable(
  columns: Array<{ key: string; label: string; maxWidth?: number }>,
  rows: Array<Record<string, unknown>>
): string {
  if (rows.length === 0) return "No results."

  const widths = columns.map((column) => {
    const cellLengths = rows.map(
      (row) =>
        truncate(stringifyValue(row[column.key]), column.maxWidth ?? 32).length
    )
    return Math.max(column.label.length, ...cellLengths)
  })

  const header = columns
    .map((column, index) => column.label.padEnd(widths[index]))
    .join("  ")

  const separator = widths.map((width) => "-".repeat(width)).join("  ")

  const body = rows
    .map((row) =>
      columns
        .map((column, index) =>
          truncate(
            stringifyValue(row[column.key]),
            column.maxWidth ?? widths[index]
          ).padEnd(widths[index])
        )
        .join("  ")
    )
    .join("\n")

  return `${header}\n${separator}\n${body}`
}

function renderKeyValueLines(entries: Array<[string, unknown]>): string {
  const labelWidth = Math.max(...entries.map(([label]) => label.length))
  return entries
    .map(
      ([label, value]) =>
        `${label.padEnd(labelWidth)} : ${stringifyValue(value)}`
    )
    .join("\n")
}

function formatDateSummary(value: unknown): string {
  if (typeof value !== "string") return stringifyValue(value)
  return value.replace("T", " ").replace(".000Z", "Z")
}

function renderDetailBody(label: string, value: string): string {
  return `\n${label}:\n${sanitizeCliText(value)}`
}

export function renderHelpText(): string {
  return [
    "FeedbackHive CLI",
    "",
    "Usage:",
    `  ${CLI_PRIMARY_COMMAND} <group> <action> [options] [arguments]`,
    `  ${CLI_COMMAND_ALIAS} <group> <action> [options] [arguments]`,
    "",
    "Auth:",
    `  ${CLI_PRIMARY_COMMAND} login`,
    `  ${CLI_PRIMARY_COMMAND} auth login`,
    `  ${CLI_PRIMARY_COMMAND} auth login --method token --token fhp_xxx`,
    `  ${CLI_PRIMARY_COMMAND} auth login --method web`,
    `  ${CLI_PRIMARY_COMMAND} status`,
    `  ${CLI_PRIMARY_COMMAND} auth status`,
    `  ${CLI_PRIMARY_COMMAND} logout`,
    `  ${CLI_PRIMARY_COMMAND} auth logout`,
    "",
    "Projects:",
    `  ${CLI_PRIMARY_COMMAND} projects list [--status active] [--visibility private]`,
    `  ${CLI_PRIMARY_COMMAND} projects get <projectId>`,
    `  ${CLI_PRIMARY_COMMAND} projects create --title "Roadmap" [--description "..."]`,
    "",
    "Tasks:",
    `  ${CLI_PRIMARY_COMMAND} tasks list <projectId> [--status pending] [--group <groupId|uncategorized>]`,
    `  ${CLI_PRIMARY_COMMAND} tasks list "https://feedbackhive.app/en/projects/<projectId>?group=<groupId>"`,
    `  ${CLI_PRIMARY_COMMAND} tasks mine [--limit 50] [--cursor <taskId>]`,
    `  ${CLI_PRIMARY_COMMAND} tasks get <projectId> <taskId>`,
    `  ${CLI_PRIMARY_COMMAND} tasks create <projectId> --title "Ship CLI"`,
    `  ${CLI_PRIMARY_COMMAND} tasks update <projectId> <taskId> [--title "..."] [--status done]`,
    `  ${CLI_PRIMARY_COMMAND} tasks update <projectId> <taskId> --task-group-id <groupId>`,
    `  ${CLI_PRIMARY_COMMAND} tasks update <projectId> <taskId> --clear-task-group`,
    `  ${CLI_PRIMARY_COMMAND} tasks delete <projectId> <taskId>`,
    "",
    "Task groups:",
    `  ${CLI_PRIMARY_COMMAND} task-groups list <projectId>`,
    `  ${CLI_PRIMARY_COMMAND} task-groups create <projectId> --name "Launches"`,
    `  ${CLI_PRIMARY_COMMAND} task-groups update <projectId> <groupId> [--name "..."] [--order 2]`,
    `  ${CLI_PRIMARY_COMMAND} task-groups delete <projectId> <groupId>`,
    "",
    "Note folders:",
    `  ${CLI_PRIMARY_COMMAND} note-folders list <projectId>`,
    `  ${CLI_PRIMARY_COMMAND} note-folders create <projectId> --name "Research"`,
    `  ${CLI_PRIMARY_COMMAND} note-folders update <projectId> <folderId> [--name "..."] [--order 2]`,
    `  ${CLI_PRIMARY_COMMAND} note-folders delete <projectId> <folderId>`,
    "",
    "Comments:",
    `  ${CLI_PRIMARY_COMMAND} comments list <projectId> <taskId>`,
    `  ${CLI_PRIMARY_COMMAND} comments create <projectId> <taskId> --content "<p>Looks good</p>"`,
    "",
    "Notes:",
    `  ${CLI_PRIMARY_COMMAND} notes list <projectId> [--include-content]`,
    `  ${CLI_PRIMARY_COMMAND} notes get <projectId> <noteId>`,
    `  ${CLI_PRIMARY_COMMAND} notes create <projectId> --title "Meeting notes"`,
    `  ${CLI_PRIMARY_COMMAND} notes update <projectId> <noteId> [--title "..."] [--content "<p>...</p>"]`,
    `  ${CLI_PRIMARY_COMMAND} notes update <projectId> <noteId> [--folder-id <id> | --clear-folder] [--pinned | --no-pinned]`,
    `  ${CLI_PRIMARY_COMMAND} notes delete <projectId> <noteId>`,
    `  ${CLI_PRIMARY_COMMAND} notes import-call [projectId|projectUrl] [--choices <id,id>] [--file transcript.md] [--folder "Calls"] [--title "..."]`,
    "    Reads a call transcript (Markdown, or JSON with a markdown field) from stdin or --file.",
    "    Without a project, macOS shows a picker with recent projects first; --choices limits it. --folder \"\" saves outside a folder.",
    "",
    "Global options:",
    "  --url, --token, --method, --config, --json, --help",
    "",
    "Environment:",
    "  FBH_URL, FBH_TOKEN, FBH_CONFIG",
  ].join("\n")
}

function renderMyTasks(data: Record<string, unknown>): string {
  const user = data.user as { name?: unknown } | undefined
  const tasks = (data.tasks as Array<Record<string, unknown>>) ?? []
  const lines = [
    `Open tasks assigned to ${stringifyValue(user?.name)}`,
    "",
    renderTable(
      [
        { key: "id", label: "ID", maxWidth: 18 },
        { key: "projectTitle", label: "Project", maxWidth: 20 },
        { key: "title", label: "Title", maxWidth: 28 },
        { key: "status", label: "Status", maxWidth: 12 },
        { key: "priority", label: "Priority", maxWidth: 10 },
        { key: "dueDate", label: "Due", maxWidth: 10 },
      ],
      tasks.map((task) => ({
        ...task,
        dueDate:
          typeof task.dueDate === "string" ? task.dueDate.slice(0, 10) : null,
      }))
    ),
  ]

  if (typeof data.nextCursor === "string" && data.nextCursor) {
    lines.push(
      "",
      `More tasks: ${CLI_PRIMARY_COMMAND} tasks mine --cursor ${sanitizeCliText(data.nextCursor)}`
    )
  }

  return lines.join("\n")
}

function renderAuthStatus(
  config: ResolvedCliConfig,
  connected: boolean,
  projectCount: number
): string {
  return renderKeyValueLines([
    ["Configured", config.url && config.token ? "yes" : "no"],
    ["URL", config.url ?? "-"],
    ["Auth mode", config.authMode ?? "-"],
    ["URL source", config.urlSource],
    ["Token", config.token ? "configured" : "missing"],
    ["Token source", config.tokenSource],
    ["Config path", config.configPath],
    ["Config path source", config.configSource],
    ["Connection", connected ? "ok" : "not checked"],
    ["Projects sampled", projectCount],
  ])
}

function renderProjectDetail(data: Record<string, unknown>): string {
  const project = data.project as Record<string, unknown>
  const taskCounts =
    (data.taskCounts as {
      byStatus?: Array<{ count: number; status: string | null }>
    }) ?? {}

  const lines = [
    renderKeyValueLines([
      ["ID", project.id],
      ["Title", project.title],
      ["Slug", project.slug],
      ["Status", project.status],
      ["Visibility", project.visibility],
      ["Tags", project.tags],
      ["Owner", project.ownerId],
      ["Created", formatDateSummary(project.createdAt)],
      ["Updated", formatDateSummary(project.updatedAt)],
    ]),
  ]

  if (typeof project.description === "string" && project.description) {
    lines.push(renderDetailBody("Description", project.description))
  }

  const byStatus = Array.isArray(taskCounts.byStatus) ? taskCounts.byStatus : []
  if (byStatus.length > 0) {
    lines.push(
      `\nTask counts:\n${byStatus
        .map(
          (entry) =>
            `${sanitizeCliText(entry.status ?? "unknown")}=${stringifyValue(
              entry.count
            )}`
        )
        .join(", ")}`
    )
  }

  return lines.join("\n")
}

function renderTaskDetail(data: Record<string, unknown>): string {
  const task = data.task as Record<string, unknown>
  const assignee = task.assignee as {
    email?: string | null
    name?: string | null
  } | null

  const lines = [
    renderKeyValueLines([
      ["ID", task.id],
      ["Project", task.projectId],
      ["Title", task.title],
      ["Status", task.status],
      ["Priority", task.priority],
      ["Comments", task.commentCount],
      ["Due", formatDateSummary(task.dueDate)],
      ["Assignee", assignee?.name ?? assignee?.email ?? "-"],
      ["Created", formatDateSummary(task.createdAt)],
      ["Updated", formatDateSummary(task.updatedAt)],
    ]),
  ]

  if (typeof task.description === "string" && task.description) {
    lines.push(renderDetailBody("Description", task.description))
  }

  return lines.join("\n")
}

function renderCommentDetail(data: Record<string, unknown>): string {
  const comment = data.comment as Record<string, unknown>
  const author = comment.author as {
    email?: string | null
    name?: string | null
  } | null

  const lines = [
    renderKeyValueLines([
      ["ID", comment.id],
      ["Task", comment.taskId],
      ["Author", author?.name ?? author?.email ?? "-"],
      ["Created", formatDateSummary(comment.createdAt)],
      ["Updated", formatDateSummary(comment.updatedAt)],
    ]),
  ]

  if (typeof comment.content === "string") {
    lines.push(renderDetailBody("Content", comment.content))
  }

  return lines.join("\n")
}

function renderTaskGroupDetail(data: Record<string, unknown>): string {
  const group = data.taskGroup as Record<string, unknown>
  return renderKeyValueLines([
    ["ID", group.id],
    ["Project", group.projectId],
    ["Name", group.name],
    ["Icon", group.icon],
    ["Icon color", group.iconColor],
    ["Order", group.order],
    ["Created", formatDateSummary(group.createdAt)],
    ["Updated", formatDateSummary(group.updatedAt)],
  ])
}

function renderNoteFolderDetail(data: Record<string, unknown>): string {
  const folder = data.noteFolder as Record<string, unknown>
  return renderKeyValueLines([
    ["ID", folder.id],
    ["Project", folder.projectId],
    ["Name", folder.name],
    ["Icon", folder.icon],
    ["Icon color", folder.iconColor],
    ["Order", folder.order],
    ["Created", formatDateSummary(folder.createdAt)],
    ["Updated", formatDateSummary(folder.updatedAt)],
  ])
}

function renderNoteDetail(data: Record<string, unknown>): string {
  const note = data.note as Record<string, unknown>
  const author = note.author as {
    email?: string | null
    name?: string | null
  } | null

  const lines = [
    renderKeyValueLines([
      ["ID", note.id],
      ["Project", note.projectId],
      ["Title", note.title],
      ["Pinned", note.isPinned],
      ["Folder", (note.folder as { name?: string | null })?.name ?? "-"],
      ["Author", author?.name ?? author?.email ?? "-"],
      ["Created", formatDateSummary(note.createdAt)],
      ["Updated", formatDateSummary(note.updatedAt)],
    ]),
  ]

  if (typeof note.content === "string") {
    lines.push(renderDetailBody("Content", note.content))
  }

  return lines.join("\n")
}

export function renderCommandResponse(
  response: CommandResponse,
  config?: ResolvedCliConfig
): string {
  switch (response.kind) {
    case "help":
      return renderHelpText()
    case "auth-login":
      return renderKeyValueLines([
        ["Status", "saved"],
        ["Auth mode", response.data.authMode],
        ["URL", response.data.url],
        ["Config path", response.data.configPath],
      ])
    case "auth-logout":
      return renderKeyValueLines([
        ["Status", response.data.removed ? "removed" : "not found"],
        ["Config path", response.data.configPath],
      ])
    case "auth-status":
      return renderAuthStatus(
        config ?? (response.data.config as ResolvedCliConfig),
        response.data.connected === true,
        Number(response.data.projectCount ?? 0)
      )
    case "projects-list":
      return renderTable(
        [
          { key: "id", label: "ID", maxWidth: 18 },
          { key: "title", label: "Title", maxWidth: 28 },
          { key: "status", label: "Status", maxWidth: 12 },
          { key: "visibility", label: "Visibility", maxWidth: 12 },
          { key: "updatedAt", label: "Updated", maxWidth: 24 },
        ],
        (response.data.projects as Array<Record<string, unknown>>).map(
          (project) => ({
            ...project,
            updatedAt: formatDateSummary(project.updatedAt),
          })
        )
      )
    case "tasks-list":
      return renderTable(
        [
          { key: "id", label: "ID", maxWidth: 18 },
          { key: "title", label: "Title", maxWidth: 28 },
          { key: "status", label: "Status", maxWidth: 12 },
          { key: "priority", label: "Priority", maxWidth: 10 },
          { key: "updatedAt", label: "Updated", maxWidth: 24 },
        ],
        (response.data.tasks as Array<Record<string, unknown>>).map(
          (task) => ({
            ...task,
            updatedAt: formatDateSummary(task.updatedAt),
          })
        )
      )
    case "tasks-mine":
      return renderMyTasks(response.data)
    case "comments-list":
      return renderTable(
        [
          { key: "id", label: "ID", maxWidth: 18 },
          { key: "author", label: "Author", maxWidth: 24 },
          { key: "createdAt", label: "Created", maxWidth: 24 },
          { key: "updatedAt", label: "Updated", maxWidth: 24 },
          { key: "content", label: "Content", maxWidth: 40 },
        ],
        (response.data.comments as Array<Record<string, unknown>>).map(
          (comment) => ({
            ...comment,
            author: comment.authorName ?? comment.authorEmail ?? "-",
            content: comment.content ?? "",
            createdAt: formatDateSummary(comment.createdAt),
            updatedAt: formatDateSummary(comment.updatedAt),
          })
        )
      )
    case "notes-list":
      return renderTable(
        [
          { key: "id", label: "ID", maxWidth: 18 },
          { key: "title", label: "Title", maxWidth: 28 },
          { key: "folder", label: "Folder", maxWidth: 20 },
          { key: "pinned", label: "Pinned", maxWidth: 6 },
          { key: "updatedAt", label: "Updated", maxWidth: 24 },
        ],
        (response.data.notes as Array<Record<string, unknown>>).map((note) => ({
          ...note,
          folder: note.folderName ?? "-",
          pinned: note.isPinned,
          updatedAt: formatDateSummary(note.updatedAt),
        }))
      )
    case "task-groups-list":
      return renderTable(
        [
          { key: "id", label: "ID", maxWidth: 18 },
          { key: "name", label: "Name", maxWidth: 30 },
          { key: "icon", label: "Icon", maxWidth: 14 },
          { key: "iconColor", label: "Color", maxWidth: 10 },
          { key: "order", label: "Order", maxWidth: 6 },
          { key: "updatedAt", label: "Updated", maxWidth: 24 },
        ],
        (response.data.taskGroups as Array<Record<string, unknown>>).map(
          (group) => ({
            ...group,
            updatedAt: formatDateSummary(group.updatedAt),
          })
        )
      )
    case "note-folders-list":
      return renderTable(
        [
          { key: "id", label: "ID", maxWidth: 18 },
          { key: "name", label: "Name", maxWidth: 30 },
          { key: "icon", label: "Icon", maxWidth: 14 },
          { key: "iconColor", label: "Color", maxWidth: 10 },
          { key: "order", label: "Order", maxWidth: 6 },
          { key: "updatedAt", label: "Updated", maxWidth: 24 },
        ],
        (response.data.noteFolders as Array<Record<string, unknown>>).map(
          (folder) => ({
            ...folder,
            updatedAt: formatDateSummary(folder.updatedAt),
          })
        )
      )
    case "project-detail":
      return renderProjectDetail(response.data)
    case "task-detail":
      return renderTaskDetail(response.data)
    case "task-group-detail":
      return renderTaskGroupDetail(response.data)
    case "task-deleted":
      return renderKeyValueLines([
        ["Status", "deleted"],
        ["Task", response.data.deletedTaskId],
      ])
    case "task-group-deleted":
      return renderKeyValueLines([
        ["Status", "deleted"],
        ["Task group", response.data.deletedGroupId],
      ])
    case "note-folder-detail":
      return renderNoteFolderDetail(response.data)
    case "note-folder-deleted":
      return renderKeyValueLines([
        ["Status", "deleted"],
        ["Note folder", response.data.deletedFolderId],
      ])
    case "comment-detail":
      return renderCommentDetail(response.data)
    case "note-detail":
      return renderNoteDetail(response.data)
    case "note-imported": {
      // The last line is what a caller (a call recorder's notification)
      // shows, so it says where the note went.
      if (response.data.skipped) {
        return response.data.keptLocal
          ? "Not posted. The call notes stay on this Mac."
          : "Skipped: no project chosen."
      }
      const where = [response.data.projectTitle, response.data.folder]
        .filter(Boolean)
        .join(" / ")
      return [
        String(response.data.url),
        where ? `Call notes saved to ${where}.` : "Call notes saved.",
      ].join("\n")
    }
    case "note-deleted":
      return renderKeyValueLines([
        ["Status", "deleted"],
        ["Note", response.data.deletedNoteId],
      ])
    default:
      return "Done."
  }
}
