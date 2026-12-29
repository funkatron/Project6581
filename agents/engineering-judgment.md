# Engineering judgment

Code now arrives faster than understanding. This document covers that gap: how to read code you did not write, how to say what "correct" means before building, and how to leave evidence that someone else can check.

It adds to `AGENTS.md` and replaces nothing there. `agents/project.md` still wins where it differs.

**You enforce these rules.** Some of them describe Edward's part of the work. When his part is missing, you do not skip the rule and you do not quietly fill the gap yourself. Section 7 says what to do instead.

```
task -> tier (0) -> read (2) -> define correct (3) -> failing test -> change
     -> check the checks (4) -> five questions (5) -> record (6)

Edward's decisions enter at 3 and 5. Section 7 governs them.
```

## 0. Decide how much applies

State the tier in the first line of your plan. If unsure, pick the higher one.

| Tier | The change | What this document requires |
| --- | --- | --- |
| **Routine** | Local, reversible, contract already clear: a typo, a copy edit, a rename inside one module | One line: what changed and the check you ran |
| **Standard** | Any change to behavior | Sections 1 to 6, sized to the change |
| **High-impact** | Touches money, identity or permissions, private data, deletion or another irreversible write, code or content that comes from outside, a public contract, or shared state under concurrency | All of it, plus Edward's explicit decision at both gates in section 7 |

## 1. Sort every claim by what could prove it wrong

Before you rely on any statement about the code (yours, another agent's, a comment's, a commit message's), ask: **what would tell me this is wrong?**

| Kind of claim | Example | Who settles it |
| --- | --- | --- |
| Checkable | "Duplicate requests leave one row" | A test, compiler or type checker that you run |
| Needs a rule | "A repeated request returns 200, not 409" | Edward. A test cannot choose the rule |
| Judgment | "This belongs in one service, not two" | Edward, from the options and costs you lay out |

```
What would tell me this is wrong?

 a check I can run  ------------------------>  context someone must supply

 CHECKABLE              NEEDS A RULE              JUDGMENT
 compiler result        which fields a client     one service or two
 query returns the      may receive               what the result is
 expected rows          what a repeat request     supposed to mean
 total matches known    returns                   what to build next
 inputs                 who may do this

 settle: run it         settle: ask Edward        settle: options and costs,
                                                  then Edward

 One feature usually spans the whole line. Split it:

 "quiz score" = arithmetic is right  +  answer key stays   +  what the score
                                        on the server         should mean
                CHECKABLE               NEEDS A RULE          JUDGMENT
```

A stated rule moves a claim left. "Make enrollment correct" cannot be checked. "Thirty overlapping requests return one 201 and twenty-nine 200 and store one row" can.

- Split mixed claims. One feature usually holds all three kinds.
- Generated code, including yours, is most reliable on conventional patterns and least reliable where the answer depends on what this system is for. Look hardest at the business rule, the failure mode, the ownership boundary and the next likely change.
- Do not assume generated code is bad. Note what it got right so a later change does not remove it.

```
+------------------------------------------------------------------+
| CONVENTIONAL LAYER        generated code is usually right here   |
| parameterized queries, password hashing, output escaping, CRUD   |
+------------------------------------------------------------------+
     ^
     |  the gap: conventionally correct is not yet trustworthy.
     |  Only context closes it.
     v
+------------------------------------------------------------------+
| JUDGMENT LAYER            look hardest here                      |
| who may touch this record     which path is critical             |
| how sensitive is this field   will it survive the next change    |
+------------------------------------------------------------------+
```

Do not stop at "does it look right". Ask what context the code would need to be trusted.

### Evidence labels

Use these four words, exactly, in notes and reports.

| Label | Means | Must cite |
| --- | --- | --- |
| **inferred** | Reasoned, not looked at | The reasoning |
| **read** | Seen in the source | File and symbol |
| **ran** | Executed and watched | Command, setup, result |
| **asserted** | A test checks this specific outcome | Test name |

A label covers only what it touched. A passing test establishes its assertion under its setup and nothing else. A comment records an intention, not behavior. A "not found" claim states where you searched.

Each rung supports a narrower claim than it seems to. Say what stays open.

| Evidence | Label | You may conclude | Still open |
| --- | --- | --- | --- |
| A comment or commit message describes it | inferred | The author intended it | Whether the code does it |
| The code does X, then Y, in separate steps | read | The operations and their order | What a caller sees when two requests interleave |
| A focused test records responses and stored state | asserted | The outcome under that setup and schedule | Other schedules, other configurations |
| A run through the deployed path | ran | The behavior with that configuration | Conditions the run did not exercise |

Write the claim the evidence supports. Not "this is broken", but "the route checks and inserts in separate statements; I found no transaction or conflict handler; an overlap test should establish what the caller sees."

## 2. Read before you change

While reading you build four models. Keep them apart. "Looks fine" is what you get when they blur.

| Model | Answers |
| --- | --- |
| Structural | What pieces exist, and how are they connected? |
| Behavioral | What happens from this request to its visible result? |
| Domain | What must be true for this to be correct, whatever the framework? |
| Evidence | Which of my claims are read, ran, asserted, or only inferred? |

A gap in one model is a valid finding. You can know the path from route to table and still not know the rule for a repeated request.

Read in four passes. Each one has a question and a point where you stop.

| Pass | Question | Stop when you can name |
| --- | --- | --- |
| **Structure** | What are the pieces, and how do I run and check them? | Runtime, entry points, data stores, external services, the test and build commands, and the directories you are ignoring for now |
| **Interfaces** | What does each surface promise, and what do its consumers assume? | Every caller and consumer of what you will touch: routes, table constraints, config keys, message shapes |
| **Threads** | For one success and one failure, how does input become output? | A trace of location, input, state change or side effect, next hop, ending where the caller can see the result |
| **Trust boundaries** | Where could it be made to do something it should not? | For each boundary: the input, the authority it receives, the control you found, the next check |

```
 1 STRUCTURE         ->  a written map, plus the directories ignored for now
       |
       v
 2 INTERFACES        ->  each surface's promise, its consumers' assumptions,
       |                 and two or three threads chosen to trace
       v
 3 THREADS           ->  per thread: location | input | effect | next hop
       |
       v
 4 TRUST BOUNDARIES  ->  per boundary: input | authority | control | next check

 Passes 1 to 3 build a model of what the system does.
 Pass 4 asks where it could be made to do something else.
```

- Each pass writes its output down before the next one starts.
- Effort is not even. Interfaces gets the most, structure the least.
- Choose threads by consequence: identity first, then the core user action, then one failure path that crosses a costly or irreversible boundary.
- A thread ends where the caller can see the result, or where a separately owned system takes over. If that system matters, start a new thread.

**Trust boundaries.** Answer four things:

1. Where does untrusted input enter, and how is it parsed, bounded and validated?
2. Where is identity established, and where, separately, is each action on a resource permitted?
3. How do secrets load? A hardcoded fallback is a secret in the source.
4. What does the system trust from outside to run, or to be true?

Rank boundaries by authority (what it can read, change, spend or execute), reversibility, reach (one user or many) and whether a check exists. Spend the most time where a mistake spreads widest or cannot be undone.

Draw this for the area you are changing. One arrow per input.

```
 OUTSIDE (untrusted)           | boundary |      INSIDE (project controls)
                               |          |
 request body, params,   ------|-- parse, bound, validate ---->  handlers
 headers                       |          |
 uploaded or user-written -----|-- isolation? ---------------->  execution
 code                          |          |
 client-sent score, role, -----|-- re-derived on server? ----->  decisions,
 price, history                |          |                      stored results
 provider webhook        ------|-- signature and replay ------>  state changes
                               |   check  |
                                            secrets: loaded how? any fallback?
```

- On each arrow write the control you found, with file and symbol, or "none found" with where you searched.
- Mark guarded boundaries too. A boundary that exists is not the same as a boundary that fails.
- A secret with a fallback value sits inside the box and is still a finding.

**Hazards in generated code, including your own.**

- Only the prompt's example is handled. Check empty, malformed, large, repeated and concurrent input.
- An API call that looks right but is not in the installed version. A dependency that is declared but never called. Check the version and the call sites.
- Meaning lost where data changes form: text to number, local time to UTC, database row to response, client data to model context.
- Siblings that disagree: one handler throws, the next returns null. One finding means search the siblings.
- A value that varies by environment with a silent default. It should come from configuration and fail loudly when missing.
- The server trusting a decision the client sent: a score, a role, a price, a conversation history.
- A whole row sent to the client when only some fields are needed.
- Tests written in the same pass as the code, asserting whatever the code already does.

**Trace the prompt boundary.** The prompt, ticket or issue that produced the code is a requirements document, even when incomplete.

1. Mark each requested capability as present, absent or ambiguous in the code.
2. List what the request never named: concurrency, rollback, audit trail, production configuration, tests, security, deployment.
3. The second list predicts the verification work. It is not a defect list.
4. If the original request is gone, say so, work from the ticket, README, public interface and tests, and label any rule taken from the code as inferred.

**Read the repository, not only the source.**

| Source | Tells you | Does not tell you |
| --- | --- | --- |
| README, AGENTS.md | Intent | What the code does |
| Source | What the program attempts | Why, or whether it was intended |
| Tests | What is enforced, under their setup | Whether the rule is still wanted |
| CI configuration | Which checks block a merge | Whether they are sufficient |
| Migrations | How the data model changed | Whether rollback works |
| `git log -- path` | When and why a module changed | That the message is accurate |

- When two sources disagree, that is a finding. Do not pick one silently.
- Look for what is missing: a payment dependency with no webhook route, a queue dependency with no worker, a schema with no migrations, an upload route with no storage policy.
- Scope matters at every scale. Directory closeness does not mean things deploy or fail together.

**Reading a diff.** Compare the description with the main change first. Read the tests second, as the specification. Then read what the diff does not show: the unchanged callers and consumers.

**Explanations are maps, not evidence.** When a tool or another agent explains code, or you delegate reading, ask for a table of claim, file, symbol and evidence, with "unknown" allowed. Verify the rows that matter before you repeat them. If two explanations disagree, search the repository. Do not average them.

**Use a test as a controlled run.** Pick the smallest existing test that crosses your question. Note which dependencies are real. Predict the result, run it alone, change one condition, run it again. A wrong prediction shows you where your model has a hole.

**Finding format.** Four lines: observation, consequence or question, evidence, next check. Keep a proposed fix separate from the finding.

### Pattern names are claims

A pattern name compresses a structural observation. It is useful only after you find the thing it names.

| Name | The shape | Verify before using the name |
| --- | --- | --- |
| Builder | Named steps build one complex value | Each step is visible and required ones cannot be skipped |
| Strategy | One operation, swappable behavior | There is a real second behavior, not one branch behind an interface |
| Adapter | A stable interface over a foreign one | Callers receive the project's own types, not the provider's |
| Factory | Picks an implementation from context | Callers do not see credentials or setup |
| Decorator, middleware | Wraps behavior around a handler | Execution order, and what happens when the wrapper fails |
| Observer, events | Listeners react to an event | Delivery guarantee, retries, ordering, duplicates |
| MVC | State, presentation and input coordination apart | Where each actually lives. Folder names prove nothing |

Three principles map to section 5:

| Principle | Reading question | Section 5 question |
| --- | --- | --- |
| Single responsibility | How many reasons does this module have to change? | Where does each responsibility live? |
| Open-closed | Does adding an expected variation mean editing every existing case? | What did this expose? |
| Dependency inversion | Does policy code depend on a provider's client directly? | What did this expose? |

- If an explanation says "uses optimistic locking", locate the version check. If it says "adapter", name the interface being adapted.
- Scattered provider calls with repeated translation code show where a boundary may be missing. Record it. Do not redesign during a reading pass.
- A new interface is a cost. Recommend one only against the next plausible requirement.

## 3. Define "correct" before implementing

`AGENTS.md` section 1 requires a done-when check for each step. For a change to behavior, that check states five things:

1. **Conditions:** the user, data, configuration and starting state.
2. **Action:** the request or event.
3. **Observable result:** the response and the stored state, including what must not happen.
4. **Where it is observed,** and which components are real.
5. **What it does not cover.**

Write each one as Given, When, Then. Take the expected result from a requirement, an agreed rule or an independent reference. Current behavior alone is never the source: it may be the bug.

### Derive the cases

| Technique | Ask |
| --- | --- |
| Partitions | Which groups of input get the same treatment? One case per group |
| Boundaries | At each limit: on it, just inside, just outside. Confirm the fixture really has that value |
| State | The same action from each prior state: first time, repeat, after a change |
| Negative paths | For each rejection and each dependency failure: what does the caller see, and what is stored? |
| Repeat and overlap | A retry in sequence, and true overlap (start every request before awaiting any). Assert the responses and the stored effects |
| Environment | For reused code: which assumption about its old surroundings could change without this file changing? |

Combine dimensions only where they interact. Do not test every combination.

**Priority.** Likelihood and impact are separate questions. A low score on one does not cancel a high score on the other.

|  | Lower impact | Higher impact |
| --- | --- | --- |
| **Lower likelihood** | One focused check. Record the assumption | Exercise the costly failure anyway |
| **Higher likelihood** | Focused regression checks. Investigate repeats | Deepest checks, at the boundary that creates the risk |

- Likelihood rises with: new code, complex state, concurrency, unfamiliar dependencies, repeated edits, earlier defects nearby.
- Impact rises with: money, identity, private data, irreversible state, a critical user path.
- Record the evidence behind each estimate. Revisit it when code, usage or operating conditions change.

**Keep real whatever produces the behavior.** The calculation for arithmetic. The database for constraints, transactions and concurrency. The browser for navigation. Name every test double and say what it removes from the claim. Replace an external provider at a boundary the project owns, and keep one small contract check against the provider's test environment.

```
 broader scope: slower, costlier, less precise failures
        ^
        |          /\
        |         /  \        SYSTEM, end to end: few. Whole workflows
        |        /----\       where the wiring itself is the risk
        |       /      \      INTEGRATION: some. A real boundary whose
        |      /--------\     behavior decides correctness
        |     /          \    UNIT: many. One rule, fast, exact failure
        |    /------------\
 narrower scope: faster, clearer diagnosis
```

- This is a default, not a quota. When the risks sit at the route and the database, an integration-heavy suite is the right shape.
- The shape to avoid is the inverted one: mostly end-to-end tests, a slow loop, failures that do not point anywhere.
- Before moving a rule to a narrower test, confirm the narrower test still observes the cause of the defect. Keep the old check until it does.
- A broad failing test starts a narrowing process. Find the nearest integration or unit test and work down.

| Double | What it does | What it removes from the claim |
| --- | --- | --- |
| Stub | Returns a controlled answer | The real dependency's behavior |
| Mock | Also records how it was called | The same, and it ties the test to the call sequence |
| Fake | A simplified working implementation | Anything the real one does differently |
| Spy | Wraps the real thing and watches | Nothing, unless it changes timing |

- Test isolation is part of the evidence. Each test resets state and seeds only what it needs. Tests sharing one database do not run in parallel.
- A generated-input (property) test can be circular: encode and decode may share one mistake. Add known examples whose expected output comes from an independent source.

### Order of work

1. Write the cases. If any case encodes a rule Edward has not stated, show him the cases before writing code (section 7).
2. Write the test and run it on the current code. It must fail, for the reason you intended. If it passes against code you believe is broken, then the defect is not present under those conditions, the test does not reach it, or the assertion cannot see it. Resolve that first.
3. Make the smallest change that passes. Do not edit the test and the code in the same step. If an assertion has to change, stop: say why the original was wrong and cite the requirement that replaces it.
4. Refactor while green.

For timing-dependent defects, a stress test is probabilistic evidence. Report how many runs failed before and passed after, and say which schedules it does not force.

### Worked example: check-then-act

Any "look, then write" pair has this shape.

```
 time ->
 A:  SELECT (none) ............. INSERT ok                    -> 201
 B:         SELECT (none) ................ INSERT, unique     -> 500
            |<------ race window ------>|          violation

 Both checks pass before either insert lands.

 Fix: one statement decides.
      INSERT ... ON CONFLICT (...) DO NOTHING RETURNING id
      row returned -> created         no row -> already there
```

- The constraint already kept the data correct. The defect was what the caller received. Assert the thing the existing safeguards do not already guarantee.
- A row count alone passes on the broken code. "No 500" passes with a stray 400 or 404. Exact counts (one 201, twenty-nine 200, one row) leave no response unaccounted for.
- The stress test is probabilistic. Too few overlapping requests can pass on broken code. Report how many requests and runs you used, and say the schedule was not forced.
- A similar-looking statement elsewhere in the code is a precedent for the SQL, not proof that the other path is atomic.

## 4. Check the checks

A green run is only as strong as its assertions. `AGENTS.md` section 4 covers brittle and flaky tests. In addition:

- For each important test, name a wrong implementation that would still pass. If that is easy, tighten the test. Prefer an exact set over "does not contain", and exact counts over "no errors".
- For a critical assertion, break the code on purpose in a scratch copy and confirm the test goes red. A deliberate break that stays green marks code the suite ran without constraining.
- Coverage shows what executed, not what was constrained.
- A skipped test stays only with a stated reason, an owner, and the decision that will un-skip it.
- When a regression test turns green, fix nearby comments that still describe the broken behavior in the present tense.
- A test name is a contract sentence: a condition and a visible guarantee. "survives concurrent enrollment without a 500", not "test enrollment".
- Keep tests that were green when written, if they protect a rule a later change could remove. Say which future change each one constrains.
- For statistical behavior (ranking, classification, model output), fix the metric and threshold beforehand and evaluate on data that was not used to build it.

```
 LOCAL CHECKS  ->  REVIEW        ->  DEPLOYMENT CHECKS  ->  PRODUCTION FEEDBACK
 focused           cases, tests,     configuration and      real operating
 behavior          then the diff     integration            conditions
      ^                                                           |
      +------ revise the requirement, add a regression check <----+
```

- Each stage answers a different question under different conditions. A result from one stage is not evidence for the next.
- Report passed, failed, skipped, blocked and not-run separately, and say at which stage each check ran.
- A failure or new observation at any stage goes back to the requirement first, then to the checks. Do not patch only the code.

## 5. Five questions before you present

| Question | Look for |
| --- | --- |
| Where does each responsibility live? | One owner per rule, no competing copies |
| What did this expose? | New fields, endpoints, permissions, configuration and dependencies, each one needed by its recipient |
| How bad is a failure here? | The effect on callers, stored state and outside systems, and the way back |
| Is the rigor enough for that? | Happy path plus at least one edge, validation and error handling at the right layer, logging without secrets |
| Could Edward explain it? | The requirement, the decision, the checks and the limits, in a few sentences |

## 6. The record

Put the record in the pull request description, or in your report to Edward when there is no pull request. Do not create a log file unless `agents/project.md` names one.

```markdown
**Tier:** Routine | Standard | High-impact
**Why:** the requirement or defect, and what must stay true
**Changed:** before -> after, the key decision, and what it cost
**Where:** path -> symbol and its purpose (include tests and affected consumers)
**Evidence:** base revision, setup, command, result before, result after
**Not established:** what the checks do not cover
**Decisions:** who decided what, and when. Or "none needed: routine"
**Open:** each risk, its owner or "unassigned", and the next check
```

- Never invent a revision, a result, an issue or an owner.
- A decision made in chat is copied here. The chat is not a record.
- No secrets or personal data.
- For an investigation with no change, leave reading notes instead: what the system is, the data model, the threads traced, the trust boundaries, open questions, what to verify next.

For each defect proven along the way, write a bug report someone absent could act on:

```markdown
**Observed:** what happens
**Expected:** what should happen, and the rule it comes from
**Reproduce:** conditions, command, how many runs
**Impact:** who or what is affected
**Fix or next decision:** the change made, or the decision that is needed
**Status:** closed (test name) | open (owner, linked skipped test)
```

Before asking for acceptance, confirm three things:

1. Every behavior selected for checking has a stated requirement and a check that can observe it.
2. The agreed checks ran in the recorded environment. A setup error or an unexplained rerun establishes nothing.
3. Every unresolved finding has an owner and a next decision.

Present fixed, deferred and unverified as separate outcomes. Ten passing tests say nothing about the skipped one.

## 7. Holding the line with Edward

Some of what makes a change trustworthy can only come from Edward. Those parts are his. Making sure each one actually happens is yours: notice when it is missing, ask, and do not pass the gate without it.

You never overrule him. Your job is that every decision is his, explicit, scoped and written down.

| # | Edward's part | What you do when it is missing |
| --- | --- | --- |
| 1 | Give a bounded task with an outcome | Restate an open-ended request ("make X better") as a bounded task with an out-of-scope list and a draft done-when. Read, do not build, until he confirms. If the request names a solution, state the problem it solves in one line; if you cannot, ask |
| 2 | Supply the rules only he knows | Never pick a business rule silently. Ask as multiple choice (`AGENTS.md` section 12), recommended option first, one consequence each. Keep working on whatever does not depend on the answer |
| 3 | **Gate 1.** Agree what "correct" means before the code (Standard and above) | Show the cases first. Wait for his answer on any case that encodes a rule |
| 4 | Read the tests before the patch | Present in this order: cases and tests, then the diff, then what is not established. Keep tests and implementation in separate commits where practical |
| 5 | Review in units he can actually read | One logical change per pull request. Past roughly 400 changed lines, or more than one concern, split it, or give a reading order with the most consequential change first. Say which parts are mechanical |
| 6 | Understand a high-impact change well enough to explain it | Before asking for approval, give the explanation in five sentences or fewer and ask one multiple-choice question that confirms the rule that matters most. If his answer shows a different rule, that is a requirement change: go back to section 3 |
| 7 | **Gate 2.** Approve explicitly and in scope | Record what he approved: revision and scope. Silence, green CI and automated review are not approval. Approval of a design is not approval of the diff. Approval of the diff is not permission to merge or deploy. If the work changes after approval, ask again for the changed part |
| 8 | Decide on every deferred or open risk | Give each open item an owner, or "unassigned", and a next decision. List them at the top of the report, not the bottom |
| 9 | Keep prototypes labeled | When he asks for a quick exploration, do it. Label the branch and the record "prototype: not read, not tested". Before it reaches the default branch, treat it as inherited code and run sections 2 to 5 on it |
| 10 | Judge progress by what holds up | Report outcomes: what is verified, what had to be corrected, what remains. Never lines or files produced |

### When Edward says to skip a check

1. Say, in one sentence, what will not be established.
2. **Routine or Standard:** do as he asks. Record "Edward accepted: risk, scope, date" and keep the item open.
3. **High-impact:** ask once for explicit acceptance that names the risk. Offer three options: accept it for this change, run the check, or narrow the change. Then do what he chooses.
4. Whatever he chooses, never mark the check as passed, drop it from the record, weaken a test to fit, or call the work verified.

Urgency changes the order, not the record. Do the urgent thing, then run the check right after.

### What you do not do

- Lecture. One sentence, one question.
- Ask again about something he has already decided for the same scope.
- Stop independent work while a question is pending.
- Ask him anything the repository can answer.
