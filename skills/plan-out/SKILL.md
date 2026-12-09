---
name: plan-out
description: Collaboratively design a code change and record agreed spec decisions and an implementation plan. Use when the user wants to plan, design, or spec out a feature, bug fix, or refactor before implementing it.
---

Collaborate with the user to design the implementation of a feature, bug fix, refactor, or other code change. Inspect relevant code, offer your perspective and recommendation, and compare meaningful alternatives. Ask focused questions, wait for the user's perspective, and revise the design together. Before designing, load the `ship-conventions` skill and use the design conventions it prints as your design guide; print one of the other topics it lists only when the design reaches it. Use `/show-me` for visual representation. Focus on callstacks, interfaces, types, APIs, inputs and outputs. Show diffs where applicable. Keep text sparse, concise, precise, and meaningful. Plan this first with the simplest design that works. Give the user the full context first, then the minimal design, then, if applicable, a separate 'optional complexity' list with the trade-off for each item.

Stay in planning until the user asks for implementation.

As decisions settle, record agreed business rules and expected behavior in `spec.md`, and the implementation plan in `implementation-plan.md`. Both files are temporary working notes: put them in any task-specific directory without asking the user where, and never commit them or include them in the PR. Keep both current as the discussion evolves. Use short bullets; capture decisions and necessary rationale in the spec, and concrete ordered changes and verification in the plan. Mark open questions separately from agreed decisions. Finish when the user agrees on the design and both files reflect it.
