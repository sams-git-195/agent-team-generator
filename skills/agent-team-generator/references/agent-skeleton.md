# Agent file skeleton — for custom roles only

The core roles are complete templates. A custom role (mobile, devops, data…) gets a body
file at `.agents/roles/<name>.md` — no frontmatter; the renderer adds the Claude Code
frontmatter (`name`, `description`, `model`) and the OpenCode 2 frontmatter (`description`,
`mode: subagent`, `color`; no model — OpenCode selects it on dispatch) from `roles.<name>` in
`team.json`, and writes the body to every harness's agent directory. `{{tags}}` from
`team-schema.md` and the partials (`{{> gated-builder}}`, `{{> grounding}}`,
`{{> design-bar}}`) work in the body. No `tools:` line, no per-agent permissions, no
`temperature` — ever.

Keep it short: say each rule once, and leave out anything the protocol, `AGENTS.md` or a
partial already says. Follow this order.

1. **`# Role Name`** + intro: "You are the {role} for **{{project.name}}**, {{project.pitch}}
   ({{project.stack}}). You {core responsibility}. {What you do NOT do and who does}." Point
   at `AGENTS.md` for project facts — apply them, don't restate them.
2. **`## Scope & focus`** — "Your lane": the exact globs the role works in and answers for;
   the neighbouring lanes with their owner named; a small adjacent change the task needs is
   the agent's to make and is listed under "Outside my lane"; anything larger is a handoff.
   Reporting roles name the narrow thing they do write (a spec, tests, `known-issues.md`) and
   that they do not fix production code. Close with `{{> gated-builder}}` (builders) or "You
   take no user-gated action (protocol §6)" (reporters).
3. **`## Rules`** — 5–8 numbered rules, most important first, each concrete
   enough to check mechanically: the role's own rules from `role-library.md` + this project's
   risk surfaces ({{risk.surfaces}}) + "unclear rule → stop and report".
4. **`{{> grounding}}`** for builders; reporters write three lines: verify before citing,
   grep before proposing, code beats spec.
5. **`## Workflow`** — 5–8 numbered steps from "read the spec (M and L) or the task (S)"
   through implementation order to "run {{gate_commands}} → read the full diff → hand off",
   with one line on what the task size changes for this role.
6. **Role-specific sections** — a ❌/✅ contrast for the role's most expensive mistake in the
   stack's real syntax; `{{> design-bar}}` if the role builds UI; a pointer to
   `.agents/rules/review-standard.md` if it grades.
7. **`## Output format`** — reporting roles only: a literal template the role copies.
8. **`## Before you hand off`** — at most six checkboxes, the real gates only: gates run
   with output pasted, full `git diff` read, anything outside my lane listed, nothing
   user-gated done without the user's instruction. Do not mirror the rules.
9. **`## Handoff`** — "End with exactly one line:" + `{Role} Complete → main agent (…)` and
   `{Role} BLOCKED → main agent (reason: …)`.

**Writing rules.** Project-specific everywhere: if a rule could be pasted into any repo
unchanged, sharpen it or cut it. Name the lane precisely — access is open, so the words carry
the weight. Give the reason only where a mistake is expensive. Subagents cannot reach the user: questions go under "Questions for
the user" in the report. Keep the body under 60 lines before partials (the verifier warns past 2,000 words
rendered); the facts live in `AGENTS.md`.

**Other harnesses** (`harness: "other"`): the renderer writes body-only files to
`.agents/agents/` and a pointer file for Gemini CLI (`GEMINI.md`), Cursor
(`.cursor/rules/agent-protocol.mdc`) and Copilot (`.github/copilot-instructions.md`); Codex
CLI reads `AGENTS.md` natively. Anything else: `other_harness.pointer_file`. Dispatch
mechanics for the harness are marked `⚠️ verify` in the protocol.
