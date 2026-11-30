#!/bin/sh
# Preview the actual shell installer banner without downloading or installing anything.
set -eu
installer_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
reset= bold= muted= brand=
if [ -t 2 ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-}" != dumb ]; then
  reset=$(printf '\033[0m')
  bold=$(printf '\033[1m')
  muted=$(printf '\033[2m')
  brand=$(printf '\033[38;5;180m')
fi
interactive=true
eval "$(sed -n '/^if "\$interactive"; then$/,/^step "Finding your release/ { /^step "Finding your release/d; p; }' "$installer_dir/install.sh")"
