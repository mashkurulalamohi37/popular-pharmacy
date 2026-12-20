#!/bin/sh
set -e

echo "=== Running database bootstrap and migrations ==="
node bootstrap-database.mjs || echo "Database bootstrap finished with notices."

echo "=== Starting MediFlow API ==="
exec node dist/index.js
