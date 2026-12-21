# Mortgage REIT Intelligence

Static public-data dashboard in an isolated GitHub Pages subdirectory. No secrets, no server, no paid API. Update data.json only. Schema 1:
- observations: ticker, date (effective), published (disclosed), metric (defined in metrics), value (number), source (HTTPS primary document), note. Unique ticker/date/metric; preserve historical points, document restatements in note.
- history: ticker/date/grain (FY or Quarter), common earnings, declarations, book and tax amounts; source URLs and basis. Null is missing. coverage = earnings/declared; proxy_coverage separate. Tax ROC = roc/tax_dps. Do not combine fiscal and quarterly observations.
- disclosures: date/ticker/type/summary/source; distinguish actual from authorized.
- reports: date/status/summary/implications (array)/coverage; one per week even if quiet.
- asof: latest successfully reviewed date, not newest observation date.
- quality: known discrepancies, missing metrics and scope. Never imply unchanged from silence.
 
The Monday ChatGPT research automation is the intended ingest writer. It must read latest data.json and its content SHA, append validated new public disclosures and observations, preserve all prior records, update the report archive and quality notes, check duplicate keys / numerical reconciliation, commit with optimistic concurrency and verify the published page. If publication is not verified, flag it instead of claiming success. Do not publish internal committee deliberations or credentials. Imported historical financial data retains original public links; it is not a new independent audit.
