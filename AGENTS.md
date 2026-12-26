# Project rules

## Git workflow

- Never push directly to `main`, including force pushes and pushes from another local branch to remote `main`.
- Work on a separate branch for every change, including documentation and project rules. Push only that branch and submit changes to `main` through a pull request.
- Treat a request to "push" as permission to push the working branch only. If currently on `main`, create a separate branch first.

## React Doctor

- After code changes, run `bunx react-doctor@latest --verbose` from the repository root before pushing or handing off the work.
- Require a full-project score of **100/100**. Fix findings and rerun the scan until it passes. Do not narrow the scan, disable rules, or suppress findings to reach the target.
- Report the score and number of files scanned. If the scan cannot finish, report the blocker and leave the check marked unverified.

## Themed controls

- Do not expose native browser or OS controls in the game UI. Use Court of Ashes styling for all controls, including menus, sliders, confirmations and their focus, selected and disabled states.
- Use themed choices instead of native select popups and ModalDialog instead of alert, confirm or prompt. Keep accessible HTML semantics, keyboard operation, visible focus and touch support. Fully style range tracks, fills and thumbs across browsers.
