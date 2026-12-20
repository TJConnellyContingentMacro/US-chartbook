# Funding research log — publication contract

The dashboard at `funding-monitor/index.html#research-log` reads `funding-monitor/funding-research.json` independently of `funding-data.json`, on page load and every five minutes while open. It keeps the last successful log visible on a failed refresh. The log is not the rates snapshot and publication of a note does not change any market data.

## Schema version 1

```json
{
  "schema_version": 1,
  "entries": [
    {
      "title": "December reserve demand elasticity: aggregate reserves remain abundant",
      "source": "Federal Reserve Bank of New York — Reserve Demand Elasticity",
      "source_url": "https://www.newyorkfed.org/research/reserve-demand-elasticity",
      "release_date": "2026-12-17",
      "release_time": "2026-12-17T10:00:00-05:00",
      "received_at": null,
      "verified_at": "2026-12-20T22:08:36.587Z",
      "summary": "Paraphrase of verified public-source facts. Distinguish estimates, proposals and actuals.",
      "interpretation": "Independent analysis, uncertainty and monitoring implications.",
      "related_sources": [
        {
          "title": "NY Fed: How Monetary Policy Tools Helped Limit Money Market Pressures at Year-End (Jan. 16, 2026)",
          "url": "https://tellerwindow.newyorkfed.org/2026/01/16/how-monetary-policy-tools-helped-limit-money-market-pressures-at-year-end/"
        }
      ]
    }
  ]
}
```

- `source_url`: stable canonical publicly accessible HTTPS URL without mail redirects, login URLs, credentials, tracking tokens or recipient details. Link only to sources fit for public sharing.
- `release_date`: the source-local publication date (YYYY-MM-DD); key for recurring release pages. `release_time`: actual timestamp with explicit offset, or null if the exact time cannot be verified. Do not invent midnight.
- `received_at`: actual public-news email receipt timestamp with explicit offset, or null if discovered directly or no reliable receipt evidence. Never put mailbox links, mailbox identifiers, addresses, subjects with private details or proprietary reports into this public record.
- `verified_at`: actual time the public source was checked, with explicit offset. Displayed times in the dashboard are Eastern. Never infer a receipt datetime from publication.
- `summary`: concise, neutral, independently checked facts in original wording; if attribution is a model, research result, staff view or preliminary release, label as such and distinguish from FOMC policy.
- `interpretation`: separate independent analytical implications and evidence limitations, not trade instructions or company-private analysis.
- `related_sources`: array of objects, each with `title` and public canonical HTTPS `url`; use [] if none.

## Safe publication

For each qualifying material public research or policy update, verify the original public source and record release and receipt/verification times. Deduplicate by canonical `source_url` + `release_date`. If no materially new information is available, no commit is necessary. On an actual revision, replace the matching record while preserving the earliest known genuine receipt timestamp. Append new release editions (including monthly updates on the same URL) without erasing history. Sort on receipt timestamp when available, otherwise verification timestamp, descending; the dashboard also sorts defensively. Preserve all other entries and the existing `schema_version:1`.

Read the file and its current blob SHA on the deployed `gh-pages` branch; validate the entire updated JSON (required fields, unique URL/date keys and no private data), then update only this file using the current blob SHA. On conflict, fetch and merge the latest version before retrying; never overwrite from stale content. After publishing, independently read back the branch and the public `funding-research.json` URL; verify the new entry renders under the existing dashboard research section. If public deployment is pending or fails, report the distinction instead of marking the change live. The separate future updater owns the automation cadence and source polling; do not embed mailbox access or secrets in frontend code.
