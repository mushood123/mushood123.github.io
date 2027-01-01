---
title: "Postgres Backup to S3 from a VPS, with Restore Tests"
date: 2026-10-09
category: "PostgreSQL"
medium: https://medium.com/@khawaja.muhammad.mushood/postgres-backup-to-s3-from-a-vps-with-restore-tests-a376976d2449
---

### A Postgres backup to S3 isn't done when the upload succeeds. Here's a tested setup for a VPS: pg\_dump with cron, encryption the server can't undo, an IAM policy that can't delete anything, alerts when cron silently stops, and a weekly job that actually restores the backup.

Most backup setups get tested exactly once: the day you need them.

That's when people find out the cron job stopped running in March because someone changed the PATH. Or that every "backup" for two weeks was a 20-byte file, because `pg_dump` failed and the script uploaded whatever came out of the pipe. Or that an attacker who got into the server deleted the backups on their way out, using the AWS keys sitting right there in `~/.aws/credentials`.

This post builds a Postgres backup to S3 for a single VPS (the same Nginx, PM2, and Postgres setup from my earlier deployment posts) and closes each of those holes. Everything below was run end to end on PostgreSQL 16 against a test database with 500,000 orders, using a local S3-compatible server. By the end you'll have a backup script, a restore test script, the S3 and IAM config, and a GitHub Actions job that restores your latest backup every Monday.

## What a good Postgres backup to S3 needs

Uploading a dump is the easy part. A setup you can trust needs five things:

1.  A dump that's consistent and fails loudly when something goes wrong.
2.  Encryption before the file leaves the server.
3.  Credentials that can add backups but never read or delete them.
4.  An alert when the job stops running, as well as when it errors.
5.  Regular, automated restores that check the data itself.

The rest of this post goes through them in that order.

## The backup script

```bash
#!/usr/bin/env bash
set -euo pipefail
DB_NAME="${DB_NAME:-app}"
BUCKET="${BUCKET:-s3://acme-db-backups}"
RECIPIENT="${RECIPIENT:-age1your-public-key-here}"   # public key only
HEALTHCHECK_URL="${HEALTHCHECK_URL:-}"   # e.g. https://hc-ping.com/<uuid>
WORK_DIR="${WORK_DIR:-/var/backups/postgres}"
ping_hc() { [ -n "$HEALTHCHECK_URL" ] && curl -fsS -m 10 --retry 3 "$HEALTHCHECK_URL$1" > /dev/null || true; }
trap 'ping_hc /fail' ERR
STAMP=$(date -u +%Y-%m-%dT%H%M%SZ)
DUMP="$WORK_DIR/$DB_NAME-$STAMP.dump"
GLOBALS="$WORK_DIR/globals-$STAMP.sql"
mkdir -p "$WORK_DIR"
trap 'rm -f "$DUMP" "$DUMP.age" "$GLOBALS" "$GLOBALS.age"' EXIT
ping_hc /start
# 1. Dump to a local file first, so a failed dump can never be uploaded as a "backup"
pg_dump --format=custom --compress=zstd:3 --no-owner --file="$DUMP" "$DB_NAME"
pg_dumpall --globals-only --no-role-passwords > "$GLOBALS"
# 2. Cheap sanity check: the archive's table of contents is readable
pg_restore --list "$DUMP" > /dev/null
# 3. Encrypt with the public key. This server can't decrypt its own backups.
age --recipient "$RECIPIENT" --output "$DUMP.age" "$DUMP"
age --recipient "$RECIPIENT" --output "$GLOBALS.age" "$GLOBALS"
# 4. Upload
aws s3 cp "$DUMP.age" "$BUCKET/daily/$DB_NAME/$STAMP.dump.age" --only-show-errors
aws s3 cp "$GLOBALS.age" "$BUCKET/daily/$DB_NAME/$STAMP.globals.sql.age" --only-show-errors
ping_hc ""
echo "Backup $STAMP uploaded ($(du -h "$DUMP.age" | cut -f1))"
```

On the test database (55 MB, 500,001 orders) this ran in about 1.5 seconds and produced a 9.4 MB encrypted file. Here's why each piece is there.

`--format=custom` gives you a compressed archive that `pg_restore` can restore selectively and in parallel. `--compress=zstd:3` needs PostgreSQL 16's client tools. On older versions, drop the flag and you'll get the default gzip compression. `pg_dump` takes a consistent snapshot without blocking reads or writes, so it's safe to run while the app is live.

`pg_dumpall --globals-only` is there because `pg_dump` doesn't include roles. Restore a dump onto a fresh server and every `GRANT` to your app user fails because the user doesn't exist. `--no-role-passwords` keeps password hashes out of the backup. You'll set passwords again after a restore, which you'd probably want to do anyway after an incident.

## Why the script dumps to a file instead of a pipe

The popular one-liner is `pg_dump mydb | gzip | aws s3 cp - s3://...`. Here's what happens when the database name is wrong, which is what a typo, a renamed database, or an expired password looks like:

```bash
$ pg_dump --format=custom app_typo | gzip > backup.dump.gz; echo "exit code: $?"
pg_dump: error: ... FATAL:  database "app_typo" does not exist
exit code: 0
$ ls -l backup.dump.gz
-rw-r--r-- 1 postgres postgres 20 ... backup.dump.gz
```

Exit code 0 and a 20-byte file. A pipeline's exit code is the last command's, and `gzip` happily compressed nothing. Cron sees success, S3 gets a "backup", and you find out on the worst possible day.

`set -o pipefail` fixes the exit code (the same command then exits 1), and it's in the script. But dumping to a file first gives a second layer: the upload line only runs after `pg_dump` and `pg_restore --list` both succeed, so a broken dump can't reach S3 at all.

Running the script with a wrong database name confirmed it: exit code 1, nothing uploaded, and a `/fail` ping to the health check. The trade-off is disk space, since the dump sits on the server for a few seconds. If your database is larger than your free disk, stream it with `pipefail` and upload to a temporary key that you only rename after success.

## Encryption the server can't undo

`age` encrypts with a public key. The matching private key lives somewhere else: your laptop, a password manager, or a CI secret for the restore test. Never on the server.

That matters for the same attacker scenario. If someone gets into the server, they can read the live database anyway, but they can't decrypt last month's backups either. Trying to decrypt with only the public key fails outright:

```bash
$ age --decrypt --identity backup-recipient.txt -o /dev/null backup.dump.age
age: error: ... unknown identity type
```

Generate the pair once with `age-keygen -o restore-key.txt`, put the `age1...` public key in the script, and move `restore-key.txt` off the server. Then store it in at least two places. A backup you can't decrypt is just an expensive random file.

## S3 and IAM: upload only, nothing else

On a VPS outside AWS (Hetzner, DigitalOcean, Contabo), the server authenticates with an IAM user's access keys. Assume those keys will leak one day and give them as little as possible:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "UploadBackupsOnly",
      "Effect": "Allow",
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::acme-db-backups/daily/*"
    }
  ]
}
```

No `ListBucket`, no `GetObject`, no `DeleteObject`. The server can add backups and do nothing else. Large files go up as multipart uploads, and AWS documents that starting, uploading parts of, and completing a multipart upload all need only `s3:PutObject`, so this policy is enough for `aws s3 cp`.

Then turn on versioning for the bucket. Without it, an attacker could still overwrite a backup with garbage using the same key name. With versioning, an overwrite creates a new version and the old one stays. For stronger protection, S3 Object Lock in governance or compliance mode blocks deletion for a set number of days, and it can be enabled on existing buckets with versioning on.

Retention goes in a lifecycle rule instead of a cleanup script, because the server isn't allowed to delete anything:

```json
{
  "Rules": [
    {
      "ID": "expire-daily-backups",
      "Filter": { "Prefix": "daily/" },
      "Status": "Enabled",
      "Expiration": { "Days": 35 },
      "NoncurrentVersionExpiration": { "NoncurrentDays": 7 },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 1 }
    }
  ]
}
```

That keeps 35 days of dailies, clears overwritten versions after a week, and removes leftovers from interrupted multipart uploads. The policy above doesn't allow `s3:AbortMultipartUpload`, so without that last rule, failed uploads would sit there and be billed indefinitely.

I'd keep dailies in S3 Standard. Standard-IA and Glacier look cheaper, but Standard-IA bills a minimum of 30 days and Glacier Instant Retrieval a minimum of 90, and the small globals file would be billed as 128 KB in either. For monthly copies kept for a year, Glacier Instant Retrieval makes sense.

## Cron, and knowing when it stops

As the `postgres` user (`sudo crontab -u postgres -e`):

```ini
PATH=/usr/local/bin:/usr/bin:/bin
15 2 * * * /usr/local/bin/pg-backup.sh >> /var/log/pg-backup.log 2>&1
```

The `PATH` line matters. Cron runs with a minimal environment, and `aws` often lives in `/usr/local/bin`, which a bare cron job may not search. Running as `postgres` means peer authentication works with no password stored anywhere.

Now the bigger problem: when cron itself stops, nothing errors. The server gets rebuilt, the crontab doesn't come back, and no failure email ever arrives because nothing ran.

That's what the health check pings are for. Services like Healthchecks.io give you a URL and expect a ping on a schedule. The script pings `/start` when it begins, the plain URL on success, and `/fail` from the `ERR` trap. If no success ping arrives within the expected window, you get alerted. The test runs confirmed the sequence: a failed run sent `/start` then `/fail`, and a good run sent `/start` then the success ping.

## The restore test

A backup you haven't restored is a hypothesis. This script downloads the newest backup, decrypts it, restores it into a scratch database, and checks the data:

```bash
#!/usr/bin/env bash
# Runs somewhere other than the production server: CI, a laptop, a small VM.
set -euo pipefail
DB_NAME="${DB_NAME:-app}"
BUCKET="${BUCKET:-s3://acme-db-backups}"
AGE_KEY_FILE="${AGE_KEY_FILE:?path to the age private key}"
SCRATCH_DB="restore_test"
MIN_ORDERS="${MIN_ORDERS:-400000}"   # roughly what production has, minus a margin
MAX_AGE_HOURS="${MAX_AGE_HOURS:-26}" # daily backups, plus slack
LATEST=$(aws s3 ls "$BUCKET/daily/$DB_NAME/" | awk '{print $4}' | grep '\.dump\.age$' | sort | tail -n 1)
[ -n "$LATEST" ] || { echo "No backups found"; exit 1; }
echo "Testing $LATEST"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"; dropdb --if-exists "$SCRATCH_DB" || true' EXIT
aws s3 cp "$BUCKET/daily/$DB_NAME/$LATEST" "$TMP/backup.dump.age" --only-show-errors
age --decrypt --identity "$AGE_KEY_FILE" --output "$TMP/backup.dump" "$TMP/backup.dump.age"
dropdb --if-exists "$SCRATCH_DB"
createdb "$SCRATCH_DB"
pg_restore --exit-on-error --no-owner --jobs=4 --dbname="$SCRATCH_DB" "$TMP/backup.dump"
ORDERS=$(psql -Atc "SELECT count(*) FROM orders" "$SCRATCH_DB")
NEWEST_HOURS=$(psql -Atc "SELECT floor(extract(epoch FROM now() - max(created_at)) / 3600) FROM orders" "$SCRATCH_DB")
ORPHANS=$(psql -Atc "SELECT count(*) FROM orders o LEFT JOIN customers c ON c.id = o.customer_id WHERE c.id IS NULL" "$SCRATCH_DB")
echo "orders=$ORDERS newest_order_age_hours=$NEWEST_HOURS orphaned_orders=$ORPHANS"
[ "$ORDERS" -ge "$MIN_ORDERS" ]       || { echo "FAIL: only $ORDERS orders"; exit 1; }
[ "$NEWEST_HOURS" -le "$MAX_AGE_HOURS" ] || { echo "FAIL: newest order is $NEWEST_HOURS hours old"; exit 1; }
[ "$ORPHANS" -eq 0 ]                  || { echo "FAIL: $ORPHANS orders without a customer"; exit 1; }
echo "Restore test passed"
```

The three checks catch different failures. The row count catches a truncated or mostly empty restore. The orphan check catches broken relationships. And the freshness check, which looks at the newest row rather than the file's timestamp, catches the sneaky one: a backup that uploads fine every night from a database that stopped getting writes, or from the wrong database entirely.

On the test database, a normal run printed `orders=500001 newest_order_age_hours=0 orphaned_orders=0` and passed in about 2 seconds. To check that the freshness rule works, the last three days of orders were deleted from the test database before taking a backup and running the test again:

```plaintext
orders=483518 newest_order_age_hours=72 orphaned_orders=0
FAIL: newest order is 72 hours old
```

`pg_restore --list`, the check most guides recommend, would have passed that backup. It only reads the archive's table of contents.

Note that `pg_restore` needs to be the same major version as `pg_dump` or newer. If the server runs Postgres 16, run the restore test with version 16 or later client tools.

## Running the restore test weekly in GitHub Actions

The restore test needs the private key and read access to the bucket, so it shouldn't run on the production server. A scheduled workflow with a throwaway Postgres container works well:

```yaml
name: Weekly restore test
on:
  schedule:
    - cron: "0 4 * * 1" # Mondays, 04:00 UTC
  workflow_dispatch:
permissions:
  contents: read
jobs:
  restore:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_PASSWORD: postgres
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 5s
          --health-retries 10
    env:
      PGHOST: localhost
      PGUSER: postgres
      PGPASSWORD: postgres
      AWS_ACCESS_KEY_ID: ${{ secrets.RESTORE_AWS_ACCESS_KEY_ID }}
      AWS_SECRET_ACCESS_KEY: ${{ secrets.RESTORE_AWS_SECRET_ACCESS_KEY }}
      AWS_DEFAULT_REGION: eu-central-1
    steps:
      - uses: actions/checkout@v7
      - run: sudo apt-get update && sudo apt-get install -y age postgresql-client-16
      - name: Write the age key
        env:
          AGE_RESTORE_KEY: ${{ secrets.AGE_RESTORE_KEY }}
        run: |
          umask 077
          printf '%s\n' "$AGE_RESTORE_KEY" > "$RUNNER_TEMP/restore-key.txt"
      - name: Restore and check the latest backup
        run: AGE_KEY_FILE="$RUNNER_TEMP/restore-key.txt" ./scripts/restore-test.sh
```

The restore job gets its own IAM user with the opposite permissions to the server: `s3:ListBucket` limited to the `daily/` prefix and `s3:GetObject` on `daily/*`, and no write access at all. If the workflow fails, GitHub emails whoever owns the scheduled workflow, so a broken backup now shows up on Monday morning instead of during an outage.

## What can go wrong

`pg_dump` isn't point-in-time recovery. With a nightly dump, a failure at 6 PM loses everything since 2:15 AM. If losing a day of writes is unacceptable, you need WAL archiving with a tool like pgBackRest or WAL-G, which is a different setup entirely.
