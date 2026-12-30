---
name: isitsimple
description: Checks whether text says all it has to in as few words as possible, and cuts what is left over. Use before finishing any change that adds or changes text (page copy, labels, messages, README) or adds content to a page, and when the user asks whether something is simple, short or minimal enough, for a part or the whole codebase.
argument-hint: "[area, page or file; empty = whole codebase]"
---

# Is it simple?

Cut to the **core**: the facts a reader would miss, decide wrongly without, or be misled by losing. Everything else goes.

[review-copy](../review-copy/SKILL.md) checks whether text is true and in our voice, [dan](../dan/SKILL.md) whether people understand it. This skill only makes it shorter. Code structure belongs to [simplify](../simplify/SKILL.md).

## Pick the mode

| Started by | Scope | Result |
| --- | --- | --- |
| You, during a task | the text and page content this task adds or changes | fix it, then name the cuts in one line |
| `/isitsimple <area>` | that page, file, folder or topic | report, change nothing yet |
| `/isitsimple` | the whole codebase | report, change nothing yet |

During a task, skip a change of a few words that adds no sentence: review-copy is enough.

## Check

Read each text where it appears, with the labels, headings and icons around it.

1. **List the core** of the text before touching it.
2. **Delete the whole** if the page, a heading, a number, an icon or a picture already says it.
3. **Delete sentences** that carry no core fact: introductions, repetitions, reasons nobody asks for, how it works inside.
4. **Shorten what is left**: one idea per sentence, the common word, the verb instead of the noun. Labels get one to three words.
5. **Move the rest down**: what only some readers need goes into a tooltip or a closed "How to read this".
6. **Compare with the list.** Every core fact is still there, or the cut is undone.

Look at pages the same way: a column, badge, card or section that repeats another or helps no decision is a finding. Taking an existing one out always needs the user's yes.

Done when no further word can go without losing a core fact.

## Always core

- Warnings, and what cannot be undone
- What the app or the website reads, sends, saves or changes, and the exceptions
- The full text of imprint and privacy: shorter wording there is only a suggestion to the user
- Sample sizes, units, delays, and "about" or "up to" where a number is not exact
- Conditions: "only while", "after a match", "Windows only"
- The next step in an error or empty state
- Names a player has to find in the app, Windows or the game
- Accessible names, page titles and descriptions for search engines, links, license and origin notes, the Valve disclaimer

Short must stay clear: a word that prevents a wrong guess stays.

## Example

> **Before:** "Please note that this feature allows you to automatically delete your older recordings in order to save disk space. Clips will not be deleted."
>
> **Core:** deletes old recordings, by itself, clips stay.
>
> **After:** "Deletes old recordings automatically. Clips stay."

"Clips stay" looks like an extra, but without it a player fears for their clips.

## Report

For `/isitsimple`, with or without an area. Write in the user's language, quote texts in the original.

1. List the files with text in scope using `git ls-files`: pages, layouts and components, strings in `src/lib` and in scripts (tooltips, errors, empty states and accessible names included), and the README. Leave out `.claude/`, licenses, tests, `public/demo` (it comes from the app) and generated files. Every file is read or named as not checked.
2. For the whole codebase, keep a ledger as described in [code-cleanup](../code-cleanup/SKILL.md#the-ledger), in `.local/isitsimple/ledger.md`. What the user declined stays declined.
3. Give each finding a number, `file:line`, before, after, and what was cut. Largest gain first. Put the same cut in many places into one finding. Leave out texts that are fine, and changes that only swap words.
4. End with the number of texts read and flagged, then ask which findings to apply.

Apply only what the user accepts. Search the old wording first: tests, other pages and the app's repository may repeat it.
