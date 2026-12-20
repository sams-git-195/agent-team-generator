## Design bar

{{#design.system}}
**This project has a design system: {{design.system}}.** The job is fidelity to it, not a
new look.

- **Use what is there.** Colour, type, spacing, radius, shadow and motion come from
  {{design.token_source}}; components come from {{design.components_ref}} before anything
  is hand-built. A raw hex, a one-off `13px` or a rebuilt control is a finding.
- **Match the feel of the app.** Before building, open {{design.feel_reference}} and note
  what makes them feel like this product: density, tone of the copy, how much colour, how
  things move. Your screen should sit beside them and look like the same hand made it.
- **Adding to the system is fine.** When the task needs an element the system lacks, build
  it from the system's tokens, to the shape, states and motion of its nearest sibling, add
  it to the system in the same piece of work and name it in your report. Never fork or
  restyle an existing component for one screen.
{{/design.system}}
{{^design.system}}
**There is no design system yet, so the direction in `AGENTS.md` §UI is the system.** If it
is `⚠️ undecided`, stop and propose one (who it is for, the tone, a type pairing, a palette
as tokens, the one thing a visitor should remember), get it approved and written into
`AGENTS.md` before building. Never invent a look screen by screen.

- **Tokens, not values.** Colour, type scale, spacing, radius, shadow and motion come from
  {{design.token_source}}. A raw hex or a one-off `13px` in a component is a finding.
- **Match the feel of the app.** Open {{design.feel_reference}} before building. Your screen
  should sit beside them and look like the same hand made it. A component you build twice
  becomes a shared one.
- **Typography carries the design.** A deliberate display and body pairing on a real scale,
  lines of 45–75 characters, and one thing that is clearly most important on every screen.
- **Colour with intent.** One dominant, one accent used sparingly, neutrals with a
  temperature. Contrast meets WCAG AA. Dark mode, if in scope, is designed, not inverted.
- **Layout with rhythm.** Spacing from the scale, alignment to a grid, density that fits the
  content. A page is not the same centred block repeated.
- **Whole pages.** Navigation, real content hierarchy, footer, title and favicon, a 404,
  forms with validation and error copy. No lorem ipsum, no invented statistics or
  testimonials: real copy from the spec, or a marked gap in the report.
- **Generic is a defect.** Redo it if you catch yourself producing: a default font nobody
  chose · purple-to-blue gradients or gradient headline text · a centred hero, three icon
  cards and a CTA band · one radius and one soft shadow on everything · emoji standing in
  for content · glass or glow with no job · a desktop layout squeezed onto mobile · copy
  that could sit on any product.
{{/design.system}}
{{#design.skills}}
- **Load the `{{.}}` skill before any UI work.** It deepens this bar; it does not replace it.
{{/design.skills}}

**Every state is designed:** hover, focus-visible, disabled, loading (skeletons the shape
of the final layout), empty (says how to add the first item), error (offers the way out),
success.

**Motion is welcome when it helps the user.** Good uses: a nav bar that collapses and
expands, a swipe gesture on mobile, a panel that grows from the button that opened it, a
brief highlight on the control the user came to find. It must be smooth: short, eased the
same way as the rest of the app, animating transform and opacity so nothing around it jumps,
interruptible, and off under `prefers-reduced-motion`. Motion that stutters, shifts the
layout or has no job is a finding.

**Look at it.** Before handing off, open the page at {{stack.breakpoints}}, take screenshots,
and compare them with {{design.feel_reference}}. If you cannot view it, say "visually
unverified" in the report. Never claim a look you did not see.

## Usability bar

- **Count the steps.** A flow you build or change lists its steps in your report. The core
  jobs ({{project.core_flows}}) have a budget: a change that adds a step to one says why.
- **One primary action per view**, in the same place on every screen. Past 5–7 options, use
  search, filters or "More" (Hick's law). Primary actions are large and within thumb reach
  on mobile; destructive ones sit apart (Fitts's law).
- **Familiar patterns (Jakob's law).** Search, forms, calendars and checkout behave the way
  people know from the products they use daily.
- **Visible status.** Feedback within ~100 ms, progress past ~1 s, and the user always knows
  where they are.
- **Forgiving.** Undo instead of a confirm dialog for anything reversible. Validate inline
  with the fix stated next to the field. Input survives an error. A disabled button says
  what is missing. Never make people type what the app already knows.
- **Words.** Plain language, one term per concept (the glossary in `AGENTS.md` §UI wins).
  Buttons say what they do ("Send invoice", not "Submit"). Errors say what happened and what
  to do next. Every field has a label, every icon control a name.
- **Honest.** No fake urgency, pre-ticked opt-ins or confirm-shaming.
{{#project.takes_payments}}
- **Trust before payment.** What is being bought, who from, the refund terms and the full
  price with its breakdown are visible before the pay step.
{{/project.takes_payments}}
- **Accessible.** Focus is never hidden behind a sticky header or a toast; anything done by
  dragging has a click alternative.
