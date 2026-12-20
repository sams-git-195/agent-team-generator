# {{project.name}} — Known Issues

Minor issues found in review and accepted for now. Each has a fix prompt: paste it to the
owning agent. **When an entry is fixed, delete it** in the same commit; git history holds
what was closed. Anything serious blocks the merge instead. An entry is added only if it
passes the bug test (`.agents/rules/review-standard.md`: expected behaviour has a source,
who it reaches, seen or unseen, can it actually happen). Check it is not already listed, and
number on from the last ID.

*(no open issues)*

<!-- entry format:
### KI-1 — short title
🟣 Minor · found YYYY-MM-DD · `path/file.ext:line` · owner: agent-name
**What:** the issue, one or two sentences
**Who:** end user / admin / operator · **Seen:** visible in UI / silent — what it affects
**Happens:** the real action that triggers it · common / edge case / rare · **Effect:** what the person experiences
**Why not fixed now:** reason
**Fix prompt:**
> self-contained prompt for the owning agent: what to change, the test to add, the gates to run
-->
