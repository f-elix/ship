---
name: naming
description: How values, fields, functions and booleans are named, so that a name says what the thing is without its declaration or a comment.
stack: [typescript]
triggers:
    fileKinds: [source, test]
---

# Naming

Name things for what they are. A reader who lands in the middle of a function should know what each name holds without looking up its declaration. Obvious beats short, and it beats clever.

## Values take the name of their type

Name a value after its type, or after its term in the project's glossary. A synonym makes the reader check whether it is the same thing.

When several values of one type are in scope, add what tells them apart: `currentPause`, `newPlanPrice`.

A name can drop part of its type when only one kind of thing could be meant there: `kind: NotificationKind` inside the notifications module.

```ts
// ❌ Bad: a synonym, and an adjective with no noun
const movePayment = (away: PauseDays, pending: PlanSwitch | null) => …

// ✅ Good
const movePayment = (pauseDays: PauseDays, pendingPlanSwitch: PlanSwitch | null) => …
```

Two kinds of value need more care, because their name is easily mistaken for something else:

- **An ID ends in `Id`**: `productId`, not `product`, even when nothing else in scope is a product. A list of them is `productIds`.
- **A repository ends in `Repository`**: `const memberRepository = yield* MemberRepository`. `members` reads as a list of Members. Any other service takes its own name in full: `const soldItems = yield* SoldItems`, not `sold`.

## Every name has its noun

An adjective, participle, preposition or verb describes a thing without saying which: `moved`, `pending`, `next`, `current`, `latest`, `read`, `from`. Add the noun: `movedPayment`, `nextPlan`, `latestInvoice`.

## Fields make sense once destructured

A field is often read away from its object, so its name has to say what it belongs to.

```ts
// ❌ Bad: `const { end, from, to } = …` says nothing
type PlanTimes = { readonly end: number };
type MovedPayment = { readonly from: number; readonly to: number };

// ✅ Good
type PlanTimes = { readonly lastPhaseEnd: number };
type MovedPayment = { readonly originalDueTime: number; readonly newDueTime: number };
```

`start` and `end` are fine on a plain range, such as a `DayRange`.

## Functions start with a verb

The verb says what the function does. Use the same one for the same job:

| The function                                   | Verb                                 | Example                           |
| ---------------------------------------------- | ------------------------------------ | --------------------------------- |
| makes a request                                | `fetch`                              | `fetchPlans(subscription)`        |
| searches or picks, and may find nothing        | `find`                               | `findStripePause(schedule, now)`  |
| reads the clock or other ambient state         | `get`                                | `getCurrentMonth()`               |
| combines several inputs into a new object      | `build`                              | `buildMembership(plan, state)`    |
| calculates                                     | `count`, `add`, `calculate`          | `countPauseDays(pauseDays)`       |
| gives one input another shape, or cleans it up | `to`, `parse`, `format`, `normalize` | `toMember(customer)`              |
| declares something, such as a kind or an error | `define`                             | `defineNotificationKind({ … })`   |
| changes something                              | the change itself                    | `movePayment(payment, pauseDays)` |
| only reads something its argument already has  | none: `xOf(y)`, below                | `scheduleOf(subscription)`        |

A read takes the verb of the layer it is called on, so the call says how far it goes:

- **A repository's read is `find…`**, whether it returns one row, a list or nothing: `memberRepository.findMembers(filter)`.
- **A service's read is `fetch…`**: `members.fetchMember(memberId)`.
- **A remote query is `get…`**: `getMember(memberId)`.

The verb also leaves the noun free for the result: `const movedPayment = movePayment(…)`.

### `xOf(y)` only reads

Use `xOf(y)` when all four are true:

1. It takes one argument. An answer that also depends on `now` or another value is a calculation or a search.
2. It only looks something up, including unwrapping it or returning `null` when it is missing. It makes no request, returns no Effect or Promise, and builds nothing new.
3. `x` is exactly what comes back: `subscriptionIdOf(invoice)` when it returns the ID.
4. It reads as "the x of y", and `y` has only one `x`.

When one is false, use a verb. When all are true, keep the `Of`: a bare `scheduleEnd(schedule)` takes the name its result needs.

## Booleans state a full fact

A boolean reads as a statement, with a subject and a verb: `pauseMustWait`, `isPastDue`, `hasEnded`. `waits` and `current` leave the reader asking what waits, or what is current.

Give each part of a compound condition such a name too:

```ts
// ✅ Good
const scheduleIsNeeded = pauseMustWait || planSwitchChanges;
```

## One name per thing, one thing per name

This holds across files. A value keeps its name through parameters, fields and destructuring: `pastDueSince: pastDue` gives one value two names. Before naming an export, search the codebase: use the name the thing already has, and pick another when the name is taken by something else.

## Amounts and durations carry their unit

When a number is an amount or a duration and its type doesn't give the unit, its name does: `priceCents`, `timeoutMs`.

A point in time goes without, and its doc comment gives the unit: `lastPhaseEnd`, `originalDueTime`. Add the unit only where the same code also handles that time in another form: `nowSeconds` beside a `now` that is a `Date`.

## A comment that explains a name belongs in the name

When a comment only says what a name refers to, move its words into the name. Delete the comment only when the new name says everything it said: a unit, a rule, a reason or a special case stays.

```ts
// ❌ Bad
/** When the current Plan's last phase ends, in Unix seconds. */
readonly end: number;

// ✅ Good
/** In Unix seconds. */
readonly lastPhaseEnd: number;
```

## Exceptions

- The parameter of a one-line callback can be short: `(a, b) => a.start - b.start`.
- `row`, `item`, `result` and the like are fine when only one is in scope, for a few lines.
- Names set by a framework, a library's idiom or a vendor's API stay as they are, such as SvelteKit's `load` or Effect's `withX` helpers. A value read from a vendor's field can keep the field's name: `const recurring = price.recurring`.
