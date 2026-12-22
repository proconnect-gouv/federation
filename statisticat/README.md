## Statisticat

Statisticat generates a CSV file from the logs from Loki for Statistics.

A first job, `extract-daily-log`, extracts logs from Loki, transforms and anonymizes them into a CSV, and publishes the CSV to a private S3 endpoint.
Loki is queried with the `logcli` binary (shipped in the image), the rest is done in Node.
The CSV must stay identical to the one produced by the former shell job (jq + Python): `src/extract-daily-log/fixtures/generate.sh` regenerates the reference file with those scripts, kept in `fixtures/legacy`.

A second job, `s3-transfer`, transfers the daily stats CSV (`fcastats_k8s-<nubo env>_<YYYYMMDD>.csv`) from the private S3 endpoint to a public S3 endpoint. Any other file of the private bucket stays private.

A third job, `publish-to-grist`, runs on a stack that can reach Grist (Internet). The admin of the networks that cannot reach the Internet, so neither Grist (RIE), writes its providers as CSV files to the `grist/` folder of the private S3 bucket, one per table, network and environment (`<table>_<network>_<environment>.csv`), overwritten at each edit. The job reads them and updates the Grist tables the way the admin does: for the `Reseau` and `Environnement` of each file, rows are added, updated or deleted. The files are kept: they are published again at each run, which writes nothing when Grist already matches them, and a failed publication is retried by the next run.
Grist is configured with the same `GRIST_*` variables as the admin.

## Use in prod

```
PRIVATE_NETWORK_S3_ACCESS_KEY_ID="<privateId>" PRIVATE_NETWORK_S3_SECRET_ACCESS_KEY="<privateKey>"  INTERNET_REACHABLE_S3_ACCESS_KEY_ID="publicKey" INTERNET_REACHABLE_S3_SECRET_ACCESS_KEY="publicKey" npm run transfer
```

## Use in dev

TypeScript is run natively by Node (type stripping), there is no build step:

```
npm run transfer
npm run extract   # requires logcli and a reachable Loki
npm run publish-to-grist   # requires a reachable Grist
npm test
npm run lint
```
