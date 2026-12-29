# Multilingual support: a playbook

This playbook explains how to build a product that ships in more than one language, and how to keep every translation correct as the product changes. Follow it when a project adds its localization mechanism, or its second language. `AGENTS.md` §9 lists the standing rules; this document explains how to meet them.

The examples assume a TypeScript web app. The approach works in any stack: swap the library and the file layout, and keep the checks.

## Terms

- **Message:** one piece of user-facing text, such as a button label, a notice or a sentence in a report.
- **Key:** the stable name the code uses to ask for a message, such as `notice.saveFailed`.
- **Catalog:** a file that maps keys to messages for one language.
- **Source language:** the language every other language is checked against, usually English.
- **Preview language:** a translation that no fluent speaker has reviewed yet.

## 1. Principles

1. **Build for a second language from day one.** Route every user-facing message through a catalog, even while the product has one language. Adding a language then means translating catalogs, not searching the code for strings.
2. **Check every language against one source language.** Every other language has the same keys as the source, and each of its messages takes the same inputs.
3. **Write whole messages; never join fragments.** A message is a complete sentence with named placeholders, such as `{count}` or `{name}`. Translators can then reorder the words. Plurals and other choices go inside the message, not in code.
4. **Store meaning, not text.** For anything saved and shown again later, such as events, notifications and history, store a code and its values, not finished text. Render it in the reader's language when it is shown.
5. **Treat an unreviewed translation as a draft.** Until a fluent speaker signs it off, the product shows that it is a preview.
6. **Let machines check structure and people check meaning.** Types and tests catch missing keys, broken syntax and dropped placeholders. A fluent reviewer judges the wording, working in a spreadsheet rather than in the code.

## 2. How the pieces fit

### Message format: ICU MessageFormat

Write messages in ICU MessageFormat, not a home-grown `{0}` scheme. On the web, the library is FormatJS `intl-messageformat`; most platforms have an equivalent.

- **Plurals:** `{count, plural, one {# file} other {# files}}`. Every plural must have an `other` case. Each language uses its own plural categories; Polish, for example, adds `few` and `many`.
- **Choices:** `{status, select, open {Open} closed {Closed} other {Unknown}}`. The case names (`open`, `closed`) are codes that the program passes in. Translators translate only the text inside the braces, never the case names. Some libraries reject hyphens in case names, so use `inReview`, not `in-review`.
- **No markup in messages.** If a message must contain a link or styled text, pass it in as a placeholder value that the code has already escaped.
- **Apostrophes:** ICU uses the plain apostrophe (') as an escape character. Write the typographic apostrophe (’) in text instead.
- **Spacing characters:** a no-break space (U+00A0) keeps a number and its unit, or two short words, on one line. A soft hyphen (U+00AD) marks where a long word may break.
- **Dates, numbers and currency:** format them with locale-aware APIs such as `Intl`. Store times in UTC and convert them for display.

Wrap the library in one small formatting function, and call only that function. It caches compiled messages per language and message, so every part of the code formats text the same way.

### Catalogs

Give each language its own folder, such as `src/i18n/en/` and `src/i18n/de/`. In each folder, keep a few catalogs, split by where the text appears. For example:

| Catalog | What it holds |
|---|---|
| `page` | Text written directly in HTML pages or templates |
| `ui` | Text the interface code shows at runtime: dialogs, notices, menus, help |
| `messages` | Text built from stored codes: events, notifications, history (see "Stored text" below) |
| `names` | Names of the types and categories the product defines |

- **Keys describe what the text is for, not what it says.** Write `upload.hint.tooLarge`, not `fileIsTooBig`; the wording can change while the key stays. Keep each catalog sorted by key.
- **Let the compiler check the keys.** The source-language catalog defines the list of keys (`type UiKey = keyof typeof UI_EN`). Every other language's catalog is declared `as const satisfies Record<UiKey, string>`. The build then fails if a translation is missing a key or has an extra one. In other languages, use the equivalent type check, or a test.
- **Begin each translated catalog with translator notes.** Write them as a comment at the top. Say whether to address the user formally or informally, and how inserted names combine with the surrounding words. Also say which words are codes, and which labels must stay short to fit their buttons.

### Text in HTML pages

Mark each element that shows text with `data-i18n="page.someKey"`. Mark translated attributes (`aria-label`, `placeholder`, `title`) with `data-i18n-attr`. One function fills every marked element when the page loads, and sets `<html lang>` to the current language. When the user changes language, reload the page. Updating the text in place is possible, but rarely worth the extra code.

### Choosing the language

Pick the first of these that applies:

1. The language the user chose in settings, if any. No choice means "Automatic".
2. Automatic: the first language in the browser's preferred list that the product supports. Treat regional variants as the base language, so `de-AT` counts as `de`.
3. The source language.

Also:

- **Share one setting.** Store the user's choice once and read it on every part of the product, such as the app and its marketing site.
- **Keep tests independent of the machine.** Tests and command-line tools always run in the source language, whatever language the machine is set to.
- **Name each language in itself.** In the language menu, write each option in its own language and mark it with `lang`: `<option value="de" lang="de">Deutsch</option>`.

### Stored text: codes, not strings

When the product saves something to show later, such as an event in a history list, save a code and its values: `{code: 'upload.failed', args: {name: 'report.pdf'}}`. When the item is displayed, look the code up in the `messages` catalog of the reader's current language.

- **Records from before the switch to codes** keep their original text and show it as it was saved.
- **The program decides what happened; the catalog decides how it reads.** No rule or calculation depends on the wording of a message.

### Marking a translation as preview

Keep a list of preview languages in the code. While a preview language is active, show a short "Preview translation" note in the settings. Remove a language from the list only after a fluent reviewer has signed it off.

## 3. Automated checks

Each of these runs in the test suite or the build, and fails loudly.

| Check | What it catches |
|---|---|
| **Type check** (`satisfies Record<Key, string>`) | A translation that is missing a key, or has a key the source doesn't. Fails at compile time. |
| **Parity test** | For every message in every language: <br>• It is valid ICU syntax. <br>• It uses no placeholder the source doesn't pass. <br>• It drops no placeholder the source uses, except one needed only for the source's grammar, such as an English ordinal ending. <br>• Every choice keeps all of the source's cases. <br>• Every choice and plural has an `other` case. |
| **Untranslated-text test** | A long sentence that is identical to the source, which usually means someone forgot to translate it. Short words and names may legitimately match. |
| **Page-text test** | A key used in HTML that is missing from the catalog, or a page key that nothing uses. |
| **Layout test** (browser automation, run once per language) | Labels that are cut off, wrap badly or overflow, at phone, tablet and desktop widths. |
| **Accessibility test** (axe or similar, run once per language) | Accessibility violations, including tap targets that shrink below the minimum size when text gets longer. |
| **Review-sheet sync test** | A message added, changed or removed in the code without the same change in the review spreadsheet (see §5). |

## 4. Layout for longer text

Translations are often 30–40% longer than English. Ways to make room:

- On narrow screens, show toolbar buttons as icons. Keep the button's name in the markup, so screen readers still announce it.
- Show counts as small badges rather than extra words.
- Show purely decorative words only on wide screens.
- Let long words break at soft hyphens.
- Use logical CSS properties (`inset-inline-end`, `text-align: start`) rather than left and right, so a right-to-left language works later.
- Never put text in images.

## 5. Human review in a spreadsheet

### Who uses it, and why

Translations are first drafted by a developer or with machine help. A fluent speaker then has to check them. Reviewers are usually not programmers, so they should never need to open the code. Give each language under review a shared spreadsheet, called the **review sheet**, with one row per message.

### What the sheet contains

| Column | Filled in by | What it holds |
|---|---|---|
| Source | the project | The message in the source language |
| Translation | the project | The current translation |
| Status | the reviewer | A dropdown: **OK** (correct as it is), **Change** (should be reworded), **Unsure** (the reviewer needs more context) |
| Suggested translation | the reviewer | The reviewer's wording, when Status is Change |
| Comment | the reviewer | A question or explanation, especially when Status is Unsure |
| Area | the project | Where the text appears in the product, such as "Settings" or "Notifications", so the reviewer can find it on screen |
| Key | the project | The message's key, so a developer can find it in the code |

Add a second tab, "How to review". Explain that words in braces are placeholders and must stay as they are. Explain that inside a choice, only the text in the inner braces is translated. Give the tone to use and any width limits.

### How a review goes

1. The reviewer uses the product in the target language, with the sheet open beside it.
2. For each row, they set Status. When it is Change, they fill in Suggested translation; when it is Unsure, they write a Comment.
3. A developer copies the accepted suggestions into the catalogs.
4. When every row is OK, the maintainer removes the language from the preview list.

### Keeping the sheet in sync with the code

**The problem.** The sheet lives outside the repository, so it can't update itself. Each time a developer adds, rewords or removes a message, the sheet falls further behind. Then the reviewer checks old wording and never sees new text.

**The fix.** The repository keeps a small file listing what the sheet currently contains, for example `docs/<language>-review.tsv`. It has one line per message: the key, the area, and a short fingerprint. The fingerprint is a hash of the source text and the translation together. It changes whenever either text changes, without copying the text into the file.

Two tools use this file:

- **A sync test** compares the catalogs with the file. It fails, naming each key, when a message is new, when a message's text has changed, or when a message no longer exists.
- **A sync script** lists exactly what to change in the sheet. It prints the rows to add and the rows to rewrite, tab-separated in the sheet's column order so they can be pasted straight in, and the keys whose rows should be deleted. Run with `--write`, it rewrites the file to match the catalogs.

**The routine when you change a message:**

1. Change the message in every language's catalog.
2. The sync test now fails and names the key.
3. Run the sync script, and make the changes it lists in the sheet:
   - **New row:** paste it at the end of its area's rows, so it picks up the Status dropdown.
   - **Rewritten row:** first move the reviewer's Status, Suggested translation and Comment aside (into the Comment column, for example), then paste the new text.
   - **Deleted key:** remove the row. If a reviewer wrote anything in it, check with them first.
4. Run the sync script with `--write`, and commit the updated file together with the text change. The sync test passes again.

## 6. Checklist: adding a language

1. Add the language code to the list of supported languages.
2. Copy the source-language catalogs into a new folder, rename their exports, and type each one against the source keys.
3. Translate, and write translator notes at the top of each catalog.
4. Register the new catalogs, and add the language to the preview list.
5. Add the language to the language menu, in its own name, with a `lang` attribute.
6. Run the build (type check), the unit tests (parity and untranslated text), and the layout and accessibility tests in the new language.
7. Create the review sheet and its sync file, and find a fluent reviewer.
8. After the reviewer signs off, remove the language from the preview list.

## 7. Adding localization to a project that has none

`AGENTS.md` §9 says not to add a localization framework unless asked. Once it is asked for:

1. Add the message library and the one formatting function.
2. Move strings into source-language catalogs, one area of the product at a time, with descriptive keys. Turn any sentence built by joining fragments into one whole message as you go.
3. Change saved text to codes plus values.
4. Add the type check and the parity test before the second language arrives, so they already guard the move.
5. Make the layout test take the language as a parameter.
