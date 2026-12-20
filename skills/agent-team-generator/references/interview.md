# Interview — one intake message, a summary to correct, then the gates

Ask with the harness's question tool when it has one (Claude Code: AskUserQuestion), else a
numbered list in chat. Never ask what Step 0 already read from the repo; show it as a row to
confirm instead.

## 1. Intake (one message)

Ask for a single paragraph, in the user's words, covering:

> What the product is and for whom (name, one-line pitch, the people who use it) · the stack
> and hosting (frontend, backend/data, auth, payments, i18n, how it deploys) · what is
> expensive to get wrong · any rules with numbers in them (fees, limits, windows) · anything
> agents must never do without being told · the two or three jobs that must be quickest for
> users. Say "undecided" for anything not settled yet.

On a re-run (`.agents/team.json` exists) ask instead: "Here is what the team file says
(summary below) — what changed?"

## 2. Summary table (the user corrects it)

Turn the paragraph plus the survey into one table — one row per `team.json` area — and label
each row's source: **repo** (read from a file: name it) · **you** (from the paragraph) ·
**default** (the skill's recommendation) · **⚠️ undecided**. Rows:

| Row | What goes in it |
|---|---|
| Product | name, pitch, personas, routes (seed `documentation/pages/`; "not decided" seeds only the README) |
| Stack | frameworks + versions, routing library ("undecided" — never assume one), styling, component library, backend/data, where server logic lives, auth pattern, payments, i18n files + interpolation, mobile |
| Commands | dev / build / lint / typecheck / test, the directory each runs from, the single-file test form. Monorepo → root-level proxies (workspace scripts, a `Makefile`) so one command per gate runs from the root; propose them if absent |
| Hygiene | the stack hygiene row(s) from `engineering-standard.md`; secret file(s); client-shipped env prefix; breakpoints (web default 375/768/1440) |
| Risk surfaces | the common set offered as a checklist — money/commission math · auth/permissions/RLS · timezones/scheduling · migrations on a live DB · third-party integrations (named) · PII/compliance · realtime/concurrency — plus free text. Money present ⇒ risk surface, automatically |
| Core flows | the two or three jobs that must be quickest (fills the Usability bar's step budget) |
| Business rules | every number as a table row; unknown → `⚠️ undecided — ask before implementing` |
| House rules | verbatim; behavioural ones go to gotchas |
| Never-do list | every deploy / DB-push / dangerous command, verbatim → protocol §6. Property-based dangers (a CLI's live mode) and environment-targeted ones (a migration whose target is `DATABASE_URL`) are named as prose there, since they cannot be a command prefix |
| Design | the design system if one exists, and where it lives (a tokens file, a component library or `components/ui` folder, Storybook, a `DESIGN.md`, a Design Chamber system): read it in Step 0 and name it here; the two or three screens that best show the feel of the app; direction (audience, tone, palette, fonts, reference sites) or `⚠️ undecided` + "the UI developer proposes a direction before the first screen"; token file; conventions |
| Team size | the profile you recommend (gate 2 below) with the one-line reason |

**Always confirm explicitly, even if the user says "looks right":** the risk surfaces and the
never-do list. Everything else accepts "looks right" as approval.

## 3. The gates (one question call, several questions)

1. **Harness** — Both Claude Code and OpenCode, kept in line (recommended; detected from
   `.claude/` or `CLAUDE.md` vs `.opencode/` or `opencode.json`) · Claude Code only · OpenCode
   only · Another (name it — Codex, Gemini CLI, Cursor, Copilot…; persona files go to
   `.agents/agents/` with a pointer file where known; dispatch mechanics marked `⚠️ verify`).
   A legacy `.opencode/agent/` directory or v1 `permission:` map is reported as "v1 layout —
   will be replaced by the v2 layout".
2. **Team size** — recommend one from the survey and say why:
   - **Lite**: one developer, qa-tester and, with a UI, browser-tester. The main agent writes
     the short spec for M tasks. Recommend for a solo or early project with no money, no
     personal data beyond a login and no shared production database.
   - **Standard**: the core roster. Recommend when there is a real risk surface, a server
     layer and a UI worth splitting, or more than one person shipping.
   - **Full**: Standard plus the security review on every risk-surface change and any custom
     roles the stack calls for (devops, mobile, data). Recommend for payments, regulated or
     personal data, or several deploy targets.

   The size of each task (S, M, L) is decided later, per task, by the main agent (protocol
   §1); the profile only sets who is on the team.
3. **Builder split** (Standard and Full, projects with both a server/data layer and a UI) — separate
   backend-developer + ui-ux-developer (recommended: parallel dispatch, tighter contracts) ·
   a single fullstack-developer (simpler; backend and UI tasks queue behind one agent — say
   so). No server/data layer → no question: drop backend-developer; ui-ux-developer may be
   renamed `developer`.
4. **Report style** — Technical (every file and decision; full gate output) · Direct with
   technical summary (recommended: files touched with a one-line reason; gate names with
   pass/fail, failures quoted) · Plain English (product-level, no file paths; "gates passed"
   or the failure in words). The shape is fixed (protocol §7); this sets depth only.
5. **Security review** (always on in Full) — yes (recommended): protocol §5 references `/security-review` on
   Claude Code and, with OpenCode, a generated `.opencode/commands/security-review.md` runs
   under qa-tester.
6. **Design skill** (projects with a UI) — `frontend-design` (recommended) · Impeccable ·
   UI/UX Pro Max · none. The team's own Design bar does not depend on any; one deepens it.
   Installed in Step 5 at the level the user picks.

Then, as part of the Step 2 roster proposal, the **model matrix**: sonnet for
product-specialist and builders, opus for architect, qa-tester and code-reviewer; builders
step up to opus on the risk surfaces, multi-module changes or a design decision; judges step
up to the strongest model available for a high-stakes risk-surface change or a second QA
round; browser-tester (UI projects) runs on sonnet or another small visual model — confirm or
adjust. Claude Code pins the baseline in each agent file; OpenCode agent files carry no pin
(the model is selected on every subagent dispatch), so no per-agent pins are asked.

Do NOT ask about git/deploy behaviour or permissions: both are fixed (open permissions, the
protocol §6 user-gated list). The never-do list decides only which commands §6 names.

## 4. Greenfield (empty repo only)

Read `greenfield.md` and offer its menu in the same question call as the gates, or right
after. The gate commands it settles go into `commands.gates` before rendering.
