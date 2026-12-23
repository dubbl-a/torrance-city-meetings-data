<!-- house-managed v0.31.1 generated=rules-list DO NOT EDIT: house render writes this list from the rule files beside it; "rulesList": false in house.json turns it off -->
Each line is a rule this repo follows. The full text is in `.claude/rules/house/`.

### claude-code.md
- Put only what Claude would get wrong without it in the root file
- Keep the auto-memory index to hooks, and hold it under its cap
- Give a domain rule a paths list that resolves, and never leave a rule file unscoped
- Make a procedure a skill, not a rule
- Keep a skill body short, its references one level deep, and its name equal to its directory
- Disable model invocation on a skill with side effects

### claude-code-hooks.md
- Make a must-hold rule a hook, fail it closed, and test it with real payloads
- Keep the committed settings narrow and the local settings local

### claude-code-sessions.md
- Set the model explicitly on every subagent and workflow agent
- Run adversarial review in a fresh subagent with a named lens
- Plan when the approach is uncertain, and clear the context after two failed corrections
- Keep a session to one task, and start fresh rather than resume a large idle one
- Treat git state as shared across sessions
- Hand off through the repo, not a standing issue
- Check for a peer session before driving shared external state

### docs.md
- Anchor every claim to a grep-able token, name only commands that exist, and run the docs gate before pushing and in the build
- Put a fact where its litmus test says it belongs
- State a rule as imperative, why, anchor, receipts, and keep dates, names, and measured numbers out of it
- Keep files under budget: cut instead of appending, trim on a fixed cadence, split only to narrow what loads, and raise a ceiling only with a written reason
- Opt a point-in-time doc out with a file-level reason
- Ship the docs and changelog edit in the same PR as the change

### engineering.md
- Build the simplest thing that answers the question
- Keep one implementation per computation, and let the gate and the report share it
- Prove a check can fail before trusting that it passed
- Verify the served artifact, not the source
- Validate the body before writing it, because a status code is not a content check
- Assert an invariant where its state is created, with a why and a remedy
- Make every waiver print its reason, and give an integrity gate none
- Read a missing field as missing, because absence is not confidence
- Demote a gate that has been wrong before
- Record a significant decision as a numbered, immutable record
- Land a build-time guard with the code it protects
- Search public prior art before building a tool, and record what you did not adopt
- Pin a framework default your output depends on, with the reason beside it
- Enumerate from the system of record, and fail hard on a missing member
- Normalize against fixed anchors, never against the live population
- Make an error message teach the fix
- Read config from the environment, and keep build, release, and run separate
- Keep shell for glue, and give every script that lives a check the gate runs

### github.md
- Gate every PR on checks that need no credential, and name what is not gated
- Give a workflow read-only permissions and pin every action by SHA
- Budget Actions minutes as account-wide money
- Open an issue instead of failing a scheduled run, and comment out a cron with its reason
- Turn on push protection, head-branch deletion, and grouped dependency updates
- Protect the default branch at the remote, and name an owner for what runs with privilege
- Make the PR template force a docs-check answer
- Close an issue only on purpose, and only on claims you checked
- Ship phased work as commits on one PR
- Stage explicit paths, never everything at once
- Classify a merged branch by its PR state, and never delete it from its own worktree
- Keep credentials out of the repo, the commit, and the chat
- Scan the built output after scrubbing the build, and plant a canary to prove the scanner fires
- Give a restricted key exactly one writable scope
- Treat a preview URL as production for exposure
- Label a non-secret as a non-secret
- Ship the community files the platform looks for, and keep issue intake as forms
- Enforce the branch policy where git resolves the ref, and let the text scan catch only the ways to disable it
