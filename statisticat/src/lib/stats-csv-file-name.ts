/**
 * Name of the daily stats CSV files: written by `extract-daily-log`, and the
 * only files `s3-transfer` publishes on the internet-reachable S3. Both sides
 * of the name live here, so that they cannot drift apart.
 */

/** e.g. `fcastats_k8s-nubo12_20231115.csv`, `day` being `YYYYMMDD`. */
export function formatStatsCsvFileName(nuboEnv: string, day: string): string {
  return `fcastats_k8s-${nuboEnv}_${day}.csv`;
}

/** Whether an S3 key is a daily stats CSV, at the root of the bucket. */
export function isStatsCsvFileName(key: string): boolean {
  return /^fcastats_k8s-[a-z0-9]+_\d{8}\.csv$/.test(key);
}
