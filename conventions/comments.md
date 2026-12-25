---
name: comments
description: Which symbols need a doc comment, when an implementation comment is worth writing, and how a comment reads.
stack: [typescript]
triggers:
    fileKinds: [source]
---

# Comments

An exported symbol gets a JSDoc comment when its name and type leave out something its callers need. That interface comment lets them use the symbol without reading the body. When the name and type say it all, write none: `/** A {@link Status}. */` over `type Status` is noise. Write the comment before the body. If it's hard to write in a sentence or two, the interface is probably doing too much: rethink it before you build it.

Exports whose contract is defined elsewhere need none: the entry points a framework calls by name (route handlers, loaders, config default exports), message catalogs, and generated files.

## Sentence structure

Every comment, JSDoc or inline, should read in one pass, front to back:

- Give every sentence a subject and a main verb. No fragments.
- Describe a noun with a participle, not with a clause that brings its own subject (an object relative clause): "the fields decoded by `EventRow`", not "the fields that `EventRow` decodes". The clause makes the reader hold the noun until the verb at the end; the participle links the two at once. The same goes for ", which": "the list's filter, kept in the Member's path", not "the list's filter, which the Member's path keeps".
    - Keep the clause when the noun is its subject, "the session that sold it", or when the participle reads worse, "a door that the scanner can open".
    - Never nest these clauses. Split the sentence.
- Keep the main verb active and name who acts: "the query sorts the rows", not "the rows sort" or "the rows are sorted". Participles are only for describing nouns.
- Put one idea in a sentence. A reader who has to go back to its start needs two sentences.
- Don't stack nouns where the first could be read as modifying the next, as in "the order events show".

```ts
// ❌ Both lists, as one, in the fields `EventRow` decodes. The type names sort in the order
//    events of the same second show: 'created', 'deleted', 'updated'.
// ✅ Merges both lists into the fields decoded by `EventRow`. The type names sort alphabetically
//    into display order, for events in the same second: 'created', 'deleted', 'updated'.
```
