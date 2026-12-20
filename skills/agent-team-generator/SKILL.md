---
name: agent-team-generator
description: Use when setting up the AI agent team for a project — scaffolding AGENTS.md, CLAUDE.md, .claude/agents, .opencode/agents files, an agent protocol, or project documentation structure. Triggers on "set up my agent team", "scaffold agents", "create AGENTS.md", or "new project agent setup".
---

# Agent Team Generator

Scaffolds a disciplined agent team for a project: a main agent that leads (no
project-manager file), specialist subagents for Claude Code and/or OpenCode 2 (or
harness-neutral files for another harness), a short process protocol whose steps scale with
the size of each task, a review standard for the roles that grade work, and a plain-English
`documentation/` system maintained as part of Definition of Done.

**How it works:** you interview, then write one file — `.agents/team.json` — and a script
renders every generated file from the templates. You never fill placeholders by hand.

**Principles.** **Gates, not lectures:** the generated files keep every step gate (spec,
gates with pasted output, self-QA, independent QA, browser test, the bounded QA loop) and say
each rule once, in the file of the role that needs it. Current models do not need the
reasoning repeated, and every extra paragraph is read on every task. **Sized to the work:**
the team profile (Lite, Standard, Full) fits the project, and the S / M / L table in protocol
§1 fits the steps to each task. Every rule names real paths, commands and business rules
from this project.
**Permission is not instruction:** permissions are open (allow-all), and what agents actually
do is set by protocol §6 — commit freely; push, PR, deploy, migrate a shared database or
destroy anything only when the user says so, then without re-asking.

## Files

| File | Read when |
|---|---|
| `references/interview.md` | Step 1 — intake, the summary table, the gates |
| `references/team-schema.md` + `fixtures/team.json` | Step 3 — every field of `team.json`, with a complete example |
| `references/engineering-standard.md` | Step 3 — the senior ladder and the stack hygiene table that fill `stack.*` |
| `references/greenfield.md` | Step 2 — empty repo only: gates, CI, env hygiene menu |
| `references/add-ons.md` | Step 5 — optional skills and the security-review option |
| `references/agent-skeleton.md` + `references/role-library.md` | Step 3 — custom roles only (mobile, devops, data…) |
| `scripts/render-team.cjs` | Step 4 — renders everything and runs the verifier |
| `scripts/verify-team.cjs` | Copied into the target's `.agents/`; re-run whenever the roster changes |
| `fixtures/sample-brief.md` | Testing the skill itself only — never read during a real run |

**Baked in, never asked:** the main agent leads and dispatches every task, S tasks included,
unless the user says otherwise; open edit access with a stated lane per
agent; the user-gated list (protocol §6); the senior ladder and its floor; the senior +
security bar for product-specialist and architect; the S / M / L size table; the Design and
Usability bars for every UI role, checked again on the running app by browser-tester;
qa-tester in every roster; allow-all
permissions written to `.claude/settings.json` and `opencode.json`; Sonnet for builders with
a step-up rule, Opus for judges (architect, qa-tester, code-reviewer).

## Workflow

**Step 0 — Survey.** Read the repo first (manifests, config, folder layout, design tokens,
CI, `.env.example`) so the interview never asks what the repo answers. On a project with a
UI, look for a design system (a tokens file, a component library or `components/ui` folder,
Storybook, a `DESIGN.md`, a Design Chamber system) and note the screens that best show the
feel of the app: both go into `design.*`. If `.agents/team.json`
exists, this is a re-run: load it, show what it says, and ask only what changed. If any of
`AGENTS.md`, `CLAUDE.md`, `.claude/agents/`, `.opencode/agents/` (or v1 `.opencode/agent/`),
`opencode.json`, `.agents/`, `documentation/` exist, say exactly what would be overwritten and
get approval first. What the renderer leaves alone: in `AGENTS.md`, everything outside the
`<!-- team:start -->` … `<!-- team:end -->` block (an `AGENTS.md` with no block is not touched;
the render goes to `.agents/AGENTS.generated.md` to merge by hand); existing `documentation/`
files and the OpenCode security-review command; any path listed in `team.json` `keep`; and the
project's own keys in `.claude/settings.json` and `opencode.json`, which are merged, not
replaced. Agent files and the protocol are regenerated: put a project's hand edits to them
in `team.json`, or list the file under `keep`.

**Step 1 — Intake and summary** (`interview.md`). One message asks for a paragraph; you turn
it plus the survey into a summary table with a source label per row, and the user corrects it.
Then one question call for the enumerable choices (harness, team size, builder split, report style,
security review, design skill) and, on an empty repo, the greenfield menu (`greenfield.md`).
Anything the user defers becomes `⚠️ undecided` in `team.json`, never a guess.

**Step 2 — Roster proposal (approval gate).** Propose the roster for the profile the user
picked: Lite is one developer, qa-tester and, with a UI, browser-tester; Standard and Full
start from the core six (product-specialist, architect, backend-developer, ui-ux-developer,
qa-tester, code-reviewer; browser-tester joins them when the project has a UI). Deviations
get one line each; the lane map (globs per role, shared files the main agent sequences; root
manifests, lockfiles, CI and tooling config are the main agent's unless there is a
devops-engineer); the model matrix (Claude Code baselines + step-up triggers from the risk
surfaces; OpenCode selects the model on each dispatch, so no pins); and on greenfield the
prescribed conventions (client singleton path, money module, schema and test locations,
token file), labelled as proposals. **Get explicit approval before writing any file.**

**Step 3 — Write `.agents/team.json`** per `team-schema.md`, with `fixtures/team.json` beside
you as the worked example. Every field names this project's real paths, commands and rules;
`stack.*` comes from the stack hygiene table in `engineering-standard.md`; the money module,
migration rule and i18n block exist only if the stack has them; the gates list is the full
list, tests included. Custom roles get a body file (`agent-skeleton.md` + `role-library.md`)
referenced from `roles.<name>.body_file`.

**Step 4 — Render and verify.** From the target root:

```bash
node <skill-dir>/scripts/render-team.cjs .agents/team.json
```

It writes every file for the chosen harness(es), seeds `documentation/`, copies the verifier
to `.agents/verify-team.cjs` and runs it. Paste the output. A `FAIL` or a render error is fixed
in `team.json` and re-rendered — never by editing a generated file by hand. On a greenfield
repo the gate-script check passes only after Step 5 creates the manifest: re-run
`node .agents/verify-team.cjs` then and paste that too. Then the checks the verifier cannot do:
read `AGENTS.md` and one builder file as the agent would — every rule concrete, nothing that
could be pasted into another repo unchanged; lanes distinct; protocol §6 names every deploy
channel and never-do item; no word-budget warning from the verifier (a file over budget
usually means a long `team.json` field that repeats `AGENTS.md`: shorten the field); `⚠️ undecided` markers only where the user actually deferred.

**Step 5 — Scaffold and add-ons.** Greenfield: scaffold what the user approved in Step 1
(`greenfield.md`), matching the gate commands in `team.json` verbatim. All repos: install the
add-ons chosen (`add-ons.md`) at the level the user picked, verify each path, never block on a
failed install.

**Step 6 — Hand over.** Outcome first. List what was generated, the `⚠️ undecided` and
`⚠️ verify` markers, and say plainly: nothing is blocked mechanically — the user-gated list in
protocol §6 is the guard. Tell the user how to work with the team: give an instruction and
the main agent sizes it S, M or L and dispatches the steps for that size, S included (say
"treat this as S", "skip the spec" or "do it yourself" to override); say "push" / "deploy" to get that done; ask for "a code
review" at any time; edit `.agents/team.json` and re-render when the roster or a
convention changes (gotchas in `AGENTS.md` are edited directly and grow over the project's
life). If the repo is git-initialised, make one scoped commit; pushing waits for the user.

## Common mistakes

| Mistake | Fix |
|---|---|
| Generic fields ("write clean code", "the main source folder") | Every field names real paths, commands and rules from the survey and the user's answers |
| Copying the fixture's facts (Fly, Alembic, Stripe) into a project without them | `fixtures/team.json` is a worked example of the shape, not of this project |
| A TypeScript hygiene rule in a Python/Go/Rust project | `stack.*` from the hygiene table row(s) for THIS stack |
| Editing a rendered file to fix a verifier FAIL | Fix `team.json`, re-render |
| A project-manager role, or `fullstack-developer` beside the two builders | The renderer refuses both; the main agent leads |
| Filling an unknown business rule with a plausible number | `⚠️ undecided — ask before implementing` |
| A long field in `team.json` that repeats what another field or `AGENTS.md` says | One fact, one place: the templates are short on purpose, keep the fields short too |
| Skipping the roster approval gate | Lane disputes surface after generation — approve first |
| Asking what the repo already says | Step 0 reads manifests and config; the summary table shows "from repo" rows for confirmation only |
