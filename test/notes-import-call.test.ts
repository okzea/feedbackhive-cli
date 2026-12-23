import assert from "node:assert/strict"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { Readable } from "node:stream"
import { describe, it } from "node:test"

import {
  buildPickerItems,
  callMarkdownToHtml,
  KEEP_LOCAL_LABEL,
  parseCallInput,
} from "../src/cli/callNotes"
import { runCli } from "../src/cli/run"

const TRANSCRIPT = [
  "# Call notes, 2026-12-11 10:00",
  "",
  "Duration: 12:30",
  "",
  "**[00:00] Me:** Hello <there> & welcome",
  "",
  "**[00:30] Them:** Thanks, _really_ glad to be here",
  "",
].join("\n")

describe("call notes parsing", () => {
  it("reads Markdown or a recorder's JSON payload", () => {
    assert.deepEqual(parseCallInput(TRANSCRIPT), {
      markdown: TRANSCRIPT.trim(),
      title: "Call notes, 2026-12-11 10:00",
    })
    const fromJson = parseCallInput(
      JSON.stringify({ version: 1, markdown: TRANSCRIPT, entries: 2 })
    )
    assert.equal(fromJson.title, "Call notes, 2026-12-11 10:00")
    assert.throws(() => parseCallInput("  "), /empty/)
    assert.throws(() => parseCallInput('{"entries": 1}'), /markdown/)
  })

  it("renders the transcript as escaped HTML without the title heading", () => {
    assert.equal(
      callMarkdownToHtml(TRANSCRIPT),
      [
        "<p>Duration: 12:30</p>",
        "<p><strong>[00:00] Me:</strong> Hello &lt;there&gt; &amp; welcome</p>",
        "<p><strong>[00:30] Them:</strong> Thanks, <em>really</em> glad to be here</p>",
      ].join("")
    )
    assert.equal(
      callMarkdownToHtml("# T\n\n_Nothing was transcribed._"),
      "<p><em>Nothing was transcribed.</em></p>"
    )
    assert.equal(callMarkdownToHtml("keep snake_case_names"), "<p>keep snake_case_names</p>")
  })

  it("treats titles that differ only by outer spaces as duplicates", () => {
    const items = buildPickerItems(
      [
        { id: "p1", title: "Alpha" },
        { id: "p2", title: "Alpha " },
      ],
      []
    )
    assert.deepEqual(
      items.map((item) => item.label),
      ["Alpha (p1)", "Alpha (p2)"]
    )
  })

  it("keeps labels unique when a title looks like a generated label", () => {
    const items = buildPickerItems(
      [
        { id: "p1", title: "Same" },
        { id: "p2", title: "Same" },
        { id: "p3", title: "Same (p1)" },
      ],
      []
    )
    const labels = items.map((item) => item.label)
    assert.equal(new Set(labels).size, labels.length)
    assert.equal(items.find((item) => item.label === "Same (p1)")?.id, "p1")
  })

  it("lists recent projects first and disambiguates duplicate titles", () => {
    const items = buildPickerItems(
      [
        { id: "p1", title: "Zeta" },
        { id: "p2", title: "Alpha" },
        { id: "p3", title: "Same" },
        { id: "p4", title: "Same" },
      ],
      ["p1", "gone"]
    )
    assert.deepEqual(
      items.map((item) => item.label),
      ["Zeta", "Alpha", "Same (p3)", "Same (p4)"]
    )
  })
})

type ToolCall = { tool: string; arguments: Record<string, unknown> }

async function importCall(
  argv: string[],
  {
    folders = [] as Array<{ id: string; name: string }>,
    pick = "Beta" as string | null,
    revealFails = false,
  } = {}
) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "fbh-import-call-"))
  const calls: ToolCall[] = []
  const pickerCalls: Array<{ items: string[]; defaultItem?: string }> = []
  const results: Record<string, unknown> = {
    list_projects: {
      projects: [
        { id: "p_a", title: "Alpha", status: "active" },
        { id: "p_b", title: "Beta", status: "active" },
        { id: "p_old", title: "Old", status: "archived" },
      ],
    },
    list_note_folders: { noteFolders: folders },
    create_note_folder: { noteFolder: { id: "f_new", name: "Calls" } },
    create_note: { note: { id: "n_1" } },
  }
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    const params = JSON.parse(String(init.body)).params
    calls.push({ tool: params.name, arguments: params.arguments })
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        result: {
          content: [{ type: "text", text: JSON.stringify(results[params.name]) }],
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    )
  }) as typeof fetch
  const out: string[] = []
  const errors: string[] = []
  const revealed: string[] = []

  const run = () =>
    runCli(["notes", "import-call", ...argv], {
      chooseFromList: async (items, options) => {
        pickerCalls.push({ items, defaultItem: options.defaultItem })
        return pick
      },
      env: {
        FBH_CONFIG: path.join(dir, "config.json"),
        FBH_TOKEN: "fhp_test",
        FBH_URL: "https://feedbackhive.test/",
      },
      fetchImpl,
      input: Readable.from([
        JSON.stringify({
          version: 1,
          markdown: TRANSCRIPT,
          transcriptPath: "/calls/one/transcript.md",
        }),
      ]),
      revealFile: async (filePath) => {
        revealed.push(filePath)
        if (revealFails) throw new Error("no Finder")
      },
      stderr: (message) => errors.push(message),
      stdout: (message) => out.push(message),
    })

  const exitCode = await run()
  return { calls, dir, errors, exitCode, out, pickerCalls, revealed, run }
}

describe("fbh notes import-call", () => {
  it("decodes a character split across stdin chunks", async () => {
    const bytes = Buffer.from(JSON.stringify({ markdown: "# Café call\n\nRésumé" }))
    const split = bytes.indexOf(0xc3) + 1
    const dir = await mkdtemp(path.join(os.tmpdir(), "fbh-import-call-"))
    let created: Record<string, unknown> | undefined
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const params = JSON.parse(String(init.body)).params
      if (params.name === "create_note") created = params.arguments
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: { content: [{ type: "text", text: JSON.stringify({ note: { id: "n" } }) }] },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    }) as typeof fetch
    try {
      const code = await runCli(["notes", "import-call", "p_x", "--folder", ""], {
        env: { FBH_CONFIG: path.join(dir, "config.json"), FBH_TOKEN: "fhp_test", FBH_URL: "https://feedbackhive.test" },
        fetchImpl,
        input: Readable.from([bytes.subarray(0, split), bytes.subarray(split)]),
        stderr: () => undefined,
        stdout: () => undefined,
      })
      assert.equal(code, 0)
      assert.equal(created?.title, "Café call")
      assert.equal(created?.content, "<p>Résumé</p>")
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it("picks a project, creates the Calls folder and the note", async () => {
    const result = await importCall([])
    try {
      assert.equal(result.exitCode, 0, result.errors.join("\n"))
      assert.deepEqual(result.pickerCalls[0], {
        items: ["Alpha", "Beta", KEEP_LOCAL_LABEL],
        defaultItem: "Alpha",
      })
      assert.deepEqual(
        result.calls.map((call) => call.tool),
        ["list_projects", "list_note_folders", "create_note_folder", "create_note"]
      )
      const note = result.calls[3].arguments
      assert.equal(note.projectId, "p_b")
      assert.equal(note.folderId, "f_new")
      assert.equal(note.title, "Call notes, 2026-12-11 10:00")
      assert.match(String(note.content), /^<p>Duration: 12:30<\/p>/)
      assert.deepEqual(result.out[0].split("\n"), [
        "https://feedbackhive.test/en/projects/p_b#notes/n_1",
        "Call notes saved to Beta / Calls.",
      ])

      // The last pick is offered first next time.
      const recent = JSON.parse(
        await readFile(path.join(result.dir, "call-notes.json"), "utf8")
      )
      assert.deepEqual(recent.recentProjectIds, ["p_b"])
      await result.run()
      assert.deepEqual(result.pickerCalls[1].items, ["Beta", "Alpha", KEEP_LOCAL_LABEL])
    } finally {
      await rm(result.dir, { recursive: true, force: true })
    }
  })

  it("reuses an existing folder and skips the picker for a project URL", async () => {
    const result = await importCall(
      ["https://feedbackhive.test/en/projects/p_x", "--folder", "calls"],
      { folders: [{ id: "f_1", name: "Calls" }] }
    )
    try {
      assert.equal(result.exitCode, 0, result.errors.join("\n"))
      assert.equal(result.pickerCalls.length, 0)
      assert.deepEqual(
        result.calls.map((call) => call.tool),
        ["list_note_folders", "create_note"]
      )
      assert.equal(result.calls[1].arguments.folderId, "f_1")
      assert.equal(result.out[0], [
        "https://feedbackhive.test/en/projects/p_x#notes/n_1",
        "Call notes saved to calls.",
      ].join("\n"))
    } finally {
      await rm(result.dir, { recursive: true, force: true })
    }
  })

  it("saves outside a folder with --folder ''", async () => {
    const result = await importCall(["p_x", "--folder", ""])
    try {
      assert.equal(result.exitCode, 0, result.errors.join("\n"))
      assert.deepEqual(result.calls.map((call) => call.tool), ["create_note"])
      assert.equal("folderId" in result.calls[0].arguments, false)
    } finally {
      await rm(result.dir, { recursive: true, force: true })
    }
  })

  it("limits the picker to --choices, archived or not", async () => {
    const result = await importCall(["--choices", "p_old,p_b"], { pick: "Old" })
    try {
      assert.equal(result.exitCode, 0, result.errors.join("\n"))
      assert.deepEqual(result.pickerCalls[0].items, ["Beta", "Old", KEEP_LOCAL_LABEL])
      assert.equal(result.calls.at(-1)?.arguments.projectId, "p_old")
    } finally {
      await rm(result.dir, { recursive: true, force: true })
    }
  })

  for (const revealFails of [false, true]) {
    it(`posts nothing when kept on this Mac${revealFails ? ", even if Finder fails" : ""}`, async () => {
      const result = await importCall([], { pick: KEEP_LOCAL_LABEL, revealFails })
      try {
        assert.equal(result.exitCode, 0, result.errors.join("\n"))
        assert.deepEqual(result.calls.map((call) => call.tool), ["list_projects"])
        assert.deepEqual(result.revealed, ["/calls/one/transcript.md"])
        assert.equal(result.out[0], "Not posted. The call notes stay on this Mac.")
      } finally {
        await rm(result.dir, { recursive: true, force: true })
      }
    })
  }

  it("creates nothing when the picker is cancelled", async () => {
    const result = await importCall([], { pick: null })
    try {
      assert.equal(result.exitCode, 0, result.errors.join("\n"))
      assert.deepEqual(result.calls.map((call) => call.tool), ["list_projects"])
      assert.deepEqual(result.revealed, [])
      assert.equal(result.out[0], "Skipped: no project chosen.")
    } finally {
      await rm(result.dir, { recursive: true, force: true })
    }
  })
})
