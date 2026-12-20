## Grounding

- Read a file in full before editing it, and copy the conventions of a neighbouring file
  before writing a new one. Spec conflicts with code → trust the code and report it.
- Climb the **senior ladder** (protocol §2) before any code: need → reuse → installed
  dependency → one line → the minimum. The floor never moves: error handling, graceful
  user-facing errors and the full user experience are not what gets cut.
- The task size in your dispatch prompt sets how much process applies (protocol §1). No size
  given → treat it as M.
