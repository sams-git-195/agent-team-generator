# agent-team-generator

An agent skill (the open [`SKILL.md` format](https://agentskills.io) — Claude Code, OpenCode,
Codex CLI, Cursor, Gemini CLI and others load it) that scaffolds a complete, disciplined AI
agent team for your project:

- a **one-message interview**: describe the product and stack in a paragraph, the skill reads
  the repo for the rest, shows you a summary table to correct, and asks only the real choices
  (harness, separate **backend + UI developers** or a single **full-stack developer**, how the
  main agent reports to you, security review, a design skill)
- **one file, rendered**: your answers go into `.agents/team.json` and `render-team.cjs` writes
  everything from the templates — no hand-filled placeholders, re-render when the roster
  changes
- `AGENTS.md` + `CLAUDE.md` foundation files
- specialist subagents for **Claude Code** (`.claude/agents/`), **OpenCode 2**
  (`.opencode/agents/`, model chosen on each dispatch) or **another harness**
  (`.agents/agents/` + a pointer file), each with a stated lane and per-project non-negotiables
- a **short process protocol** (`.agents/rules/claude-agent-protocol.md`) that keeps every
  step gate and says each rule once, with per-stack hygiene rules (TypeScript, Python, Go,
  Rust). The grading rubric lives in its own file that only the reviewing roles read
- a **team sized to the project**: Lite (one developer, QA, browser tester), Standard (the
  full roster) or Full (adds a security review on every risk-surface change)
- **steps sized to the task**: every task is S, M or L. S is build and self-QA by a
  subagent; M adds a short spec, qa-tester and the browser tester; L adds requirements, a
  full spec and a code review. A risk surface moves a task up a size
- the **senior ladder**, in every agent that writes code: does it need to exist → is it
  already in the codebase → does an installed dependency do it → can it be one line → only
  then the minimum that works — with a floor that never drops error handling, graceful
  user-facing errors, or user experience
- a **Design bar** and a **Usability bar** in every agent that builds UI. With a design
  system on record the bar is short: follow the system, match the feel of the app, add new
  components to the system when they fit it. Without one it asks for a direction before any
  pixels. Motion is welcome where it helps the user, and it has to be smooth. Plus recommended
  design skills (`frontend-design`, [Impeccable](https://github.com/pbakaus/impeccable),
  [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill))
- an independent **code-reviewer**, run at the end of every L task and whenever you ask: it reviews the diff and the code
  around it, grades findings 🔴 Blocker / 🟠 Should fix / 🟡 Nit / 🔵 FYI / 🟣 Minor, proves
  the tests can fail by changing a value, logs minor issues to
  `documentation/known-issues.md` (only ones a real user or admin can actually hit), and hands
  back a ready-to-run fix prompt
- a **browser-tester** for projects with a UI: after QA passes, a smaller visual model walks
  the changed flow in a real browser as each role, compares each changed screen with the
  design system and the screens around it, and reports with screenshots. A visible break
  from the design system fails; other polish items get one fix pass
- a QA loop that ends: acceptance criteria checked one by one, builders can rebut a finding
  with evidence, and after four failed rounds the team stops and asks you
- **one definition of a bug** for self-QA, qa-tester and code-reviewer: expected behaviour
  has a source, a real person is reached, and the path is reproduced or traced. A 🔴
  or 🟠 fails a review; standards and style are nits and never do
- **open permissions, user-gated actions**: agents may edit any file and run any command, so
  an instruction is carried through without prompts — and they commit freely but push, open
  PRs, deploy, migrate a shared database or destroy anything only when you say so, then
  without re-asking. Nothing is blocked mechanically; the protocol is the guard
- **Sonnet builders, Opus judges**: builders run on the cheaper model for well-scoped tasks
  and step up on risk surfaces, multi-module changes or design decisions; architect, QA and
  reviewer always run on the strong model
- a **mechanical verifier** (`.agents/verify-team.cjs`) left in your repo, which also warns
  when a generated file grows past its word budget
- a plain-English `documentation/` system maintained as part of Definition of Done
- optional third-party **skill add-ons** and a security-review command for OpenCode parity
  with Claude Code's built-in `/security-review`

There is no project-manager agent. The **main agent** — the session you are talking to —
leads: it sizes each task, dispatches the specialists (small tasks included) and does a task
itself only when you say so. Small tasks off a risk surface rely on the builder's self-QA;
larger ones and anything on a risk surface get a spec and go through the qa-tester.

## Install

```bash
npx agent-team-generator
```

That copies the skill to `~/.claude/skills/agent-team-generator` (Claude Code, every project).
Add `--project` to install into the current repo instead. The skill is a standard
[Agent Skill](https://agentskills.io) (`SKILL.md`), so `--harness` targets other harnesses:

| `--harness` | global                      | `--project`         |
| ----------- | --------------------------- | ------------------- |
| `claude`    | `~/.claude/skills`          | `.claude/skills`    |
| `opencode`  | `~/.config/opencode/skills` | `.opencode/skills`  |
| `codex`     | `~/.agents/skills`          | `.agents/skills`    |
| `cursor`    | `~/.cursor/skills`          | `.cursor/skills`    |
| `gemini`    | `~/.gemini/skills`          | `.gemini/skills`    |
| `agents`    | `~/.agents/skills`          | `.agents/skills`    |

`agents` is the shared location that OpenCode, Codex, Cursor and Gemini CLI all scan. For
anything else, `--to <dir>` installs into `<dir>/agent-team-generator`.

Other flags: `--force` (overwrite an existing install), `--uninstall`, `--help`.

To upgrade to the latest version:

```bash
npx agent-team-generator@latest --force
```

Or install as a **Claude Code plugin** (no Node required) — inside Claude Code run:

```
/plugin marketplace add sams-git-195/agent-team-generator
/plugin install agent-team-generator@agent-team-generator
```

## Use

Open your harness in the project you want an agent team for and run `/agent-team-generator`
(Claude Code) or just say "set up my agent team". The skill surveys the repo, asks for one
paragraph, shows a summary to correct, proposes a roster for approval, writes
`.agents/team.json`, renders every file and runs the verifier. Unknowns become explicit
`⚠️ undecided` markers — never guesses. To change the team later, edit `.agents/team.json`
and run `node <skill-dir>/scripts/render-team.cjs .agents/team.json` again.

Re-running is safe on a project that has grown its own files. In `AGENTS.md` only the block
between `<!-- team:start -->` and `<!-- team:end -->` is rewritten; an `AGENTS.md` without
that block is left alone and the render goes to `.agents/AGENTS.generated.md` for you to
merge. Docs and the security-review command are seeded once and never overwritten, the
settings files are merged rather than replaced, a file that would not change is not
rewritten, and any path listed in `team.json` `keep` is never touched.

## Repo layout

| Path | What |
|---|---|
| `skills/agent-team-generator/SKILL.md` | The skill entrypoint (survey → intake → roster → team.json → render → verify → hand over) |
| `skills/agent-team-generator/references/` | Interview, `team-schema.md`, engineering standard (hygiene table), greenfield menu, add-ons, custom-role skeleton + library |
| `skills/agent-team-generator/references/templates/` | The rendered files: protocol, AGENTS.md, every core role, docs seeds, the security-review command; `partials/` (Design bar, grounding, user-gated rule) |
| `skills/agent-team-generator/scripts/render-team.cjs` | Renders a team from `team.json` and runs the verifier |
| `skills/agent-team-generator/scripts/verify-team.cjs` | Mechanical post-generation checks; copied into the target's `.agents/` |
| `skills/agent-team-generator/fixtures/` | `team.json` (a complete worked example, also the smoke test's input) and a canned brief for testing the skill |
| `bin/cli.js` | The `npx` installer (`--harness` presets, `--to`) |
| `.claude-plugin/` | Plugin + marketplace manifests for Claude Code's `/plugin` install path |
| `scripts/test.js` | Smoke test (`npm test`): installer, template integrity, a full render of the fixture, the verifier |
| `.github/workflows/` | `ci.yml` (tests on PR + merge) and `release.yml` (publish on tag) |

## Releasing

Publishing runs from CI via npm [trusted publishing](https://docs.npmjs.com/trusted-publishers/)
— no npm token is stored in the repo or in GitHub secrets. To cut a release, bump the version
in both `package.json` and `.claude-plugin/plugin.json` (the smoke test fails if they disagree),
then:

```bash
npm version patch && git push --follow-tags
```

The tag triggers `release.yml`, which checks the tag matches `package.json`, runs the tests,
publishes with provenance, and creates the GitHub release with notes generated from the merged
PRs since the previous tag.

**One-time setup on npmjs.com** (after the first manual publish): package → Settings → Trusted
Publisher → GitHub Actions, with organization/user `sams-git-195`, repository
`agent-team-generator`, workflow filename `release.yml`, no environment. Fields are
case-sensitive.

## License

MIT
