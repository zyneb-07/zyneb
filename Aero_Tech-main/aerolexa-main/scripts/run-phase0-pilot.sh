#!/usr/bin/env bash
# run-phase0-pilot.sh
# This script is meant to be used during the Phase 0 pilot period.
# It runs the two core verification commands and captures their output
# into a JSON file that can be shared with pilots and collected for analysis.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

# Ensure we are in the right environment (NODE_OPTIONS may be needed)
export NODE_OPTIONS=${NODE_OPTIONS:---max-old-space-size=2048}

echo "=== Running tenancy-audit ==="
npx tsx scripts/tenancy-audit.mts > /tmp/tenancy-audit-output.txt 2>&1
TENANCY_EXIT=$?

echo "=== Running backup-drill ==="
npx tsx scripts/backup-drill.mjs > /tmp/backup-drill-output.txt 2>&1
BACKUP_EXIT=$?

# Build a simple summary
cat > pilot-results.json <<EOF
{
  "tenancy_audit_exit": $TENANCY_EXIT,
  "tenancy_audit_output": "$(cat /tmp/tenancy-audit-output.txt)",
  "backup_drill_exit": $BACKUP_EXIT,
  "backup_drill_output": "$(cat /tmp/backup-drill-output.txt)",
  "timestamp": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
}
EOF

echo "Pilot results written to pilot-results.json"
cat pilot-results.json