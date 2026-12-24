# Weekly claims publication

Start a review branch at the current origin/gh-pages commit. Check for another open claims PR or active publisher. Read the dated DOL bulletin, verify its release date (including holiday exceptions) and transcribe the four SA measures into a dated JSON file following the December 23 example. Each pair gives the new level and its revised prior. Record original prior levels separately from the bulletin or the previous dated release. Continuing weeks lag initial weeks by seven days.

From the repository root run:

    python tools/claims/test_stage.py
    python tools/claims/stage.py tools/claims/release-YYYY-MM-DD.json --base FULL_GH_PAGES_SHA

The runner checks FRED against both bulletin weeks and requires all intervening weeks from the previous snapshot. It checks the base before fetching and again before replacing claims.json. Its only data output is claims.json. If a date, revision or series fails, hold publication. On initial migration the baseline is the December 10 entry in labor.json. Older clients can still read that frozen entry. The updated client hides claims and reports an error when the dedicated file is unavailable. Other labor reports still use labor.json.

For ordinary releases commit only claims.json and the dated bulletin transcription. Before approval compare the entire proposed tree with the current origin/gh-pages SHA:

    python tools/claims/check_scope.py FULL_GH_PAGES_SHA tools/claims/release-YYYY-MM-DD.json
    git fetch origin gh-pages
    git diff --name-status origin/gh-pages...HEAD

Require the originally validated base to still be current, exactly the two expected paths, and a normal reviewed PR. Rebuild when the base advances. The one-time migration also includes the loader, its cache version, tests and this runbook. Never include labor.json. After Pages deployment compare anonymous claims.json bytes to the approved blob. Open /#report=claims, inspect the initial and continuing claims series, their dates, charts, table and bottom line. Verify release date and snapshot ID before releasing a downstream brief. Roll back a failed migration with a reviewed revert of the migration commit.
