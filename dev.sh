#!/bin/bash
set -e
cd "$(dirname "$0")"
if [ -x "$PWD/.tools/node-v24.12.0-darwin-arm64/bin/node" ]; then
  export PATH="$PWD/.tools/node-v24.12.0-darwin-arm64/bin:$PATH"
fi
export FOLIO_TEST_DATA="$PWD/.folio-dev"
exec npm run dev
