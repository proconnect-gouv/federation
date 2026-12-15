## Statisticat

Statisticat generates a CSV file from the logs from Loki for Statistics.

A first job, `extract-daily-log`, extracts logs from Loki, transforms and anonymizes them into a CSV, and publishes the CSV to a private S3 endpoint.
Loki is queried with the `logcli` binary (shipped in the image), the rest is done in Node.
The CSV must stay identical to the one produced by the former shell job (jq + Python): `src/extract-daily-log/fixtures/generate.sh` regenerates the reference file with those scripts, kept in `fixtures/legacy`.

A second job, `s3-transfer`, transfers the daily stats CSV (`fcastats_k8s-<nubo env>_<YYYYMMDD>.csv`) from the private S3 endpoint to a public S3 endpoint. Any other file of the private bucket stays private.

## Use in prod

```
PRIVATE_NETWORK_S3_ACCESS_KEY_ID="<privateId>" PRIVATE_NETWORK_S3_SECRET_ACCESS_KEY="<privateKey>"  INTERNET_REACHABLE_S3_ACCESS_KEY_ID="publicKey" INTERNET_REACHABLE_S3_SECRET_ACCESS_KEY="publicKey" npm run transfer
```

## Use in dev

TypeScript is run natively by Node (type stripping), there is no build step:

```
npm run transfer
npm run extract   # requires logcli and a reachable Loki
npm test
npm run lint
```
