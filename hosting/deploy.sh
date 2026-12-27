#!/bin/bash
# Puts a commit of /opt/sealary/repo.git on the site: deploy.sh [commit], by default the newest one of main. A version that
# was built before is only switched to. When a part does not answer, the version from before comes back.
set -euo pipefail

ROOT=/opt/sealary
BUILDER=sealary-build
PARTS=(indexer keeper mcp relayer web)
KEPT_VERSIONS=3

commit=$(git --git-dir="$ROOT/repo.git" rev-parse --verify "${1:-main}^{commit}")
release="$ROOT/releases/$commit"
before=$(readlink -e "$ROOT/current" || true)

# Packages may run code while they are installed, so a user without access to anything else builds. Root owns the result
# before it is used, and nothing in it can be changed through the package store, because the files are copied from there.
build() {
	rm -rf "$release"
	install -d -o "$BUILDER" "$release"
	git --git-dir="$ROOT/repo.git" archive "$commit" | runuser -u "$BUILDER" -- tar -x -C "$release"
	runuser -u "$BUILDER" -- env -i HOME="/var/lib/$BUILDER" PATH=/usr/bin:/bin CI=true bash -euc '
		cd "$1"
		set -a; . hosting/web.env; set +a
		pnpm install --frozen-lockfile --package-import-method=copy
		pnpm --filter web build
	' build "$release"
	pkill -KILL -u "$BUILDER" || true
	chown -Rh root:root "$release"
	chmod -R u=rwX,go=rX "$release"
	touch "$release/.built"
}

activate() {
	ln -sfn "$1" "$ROOT/current.new"
	mv -T "$ROOT/current.new" "$ROOT/current"
	cp -r "$1/hosting/systemd/." /etc/systemd/system/
	systemctl daemon-reload
	systemctl enable --quiet "${PARTS[@]/#/sealary-}"
	systemctl restart "${PARTS[@]/#/sealary-}"
	if ! cmp -s "$1/hosting/Caddyfile" /etc/caddy/Caddyfile; then
		install -m 644 "$1/hosting/Caddyfile" /etc/caddy/Caddyfile
		systemctl restart caddy
	fi
}

# The relayer and the keeper answer once Friendbot has funded their new wallets.
reaches() {
	curl -sS --retry 60 --retry-delay 2 --retry-all-errors --max-time 10 -o /dev/null "$@" 2>/dev/null ||
		{ echo "No good answer from ${!#}." >&2; return 1; }
}

answers() {
	local url
	for url in 8787/health 8788/health 8790/health 3000/; do
		reaches --fail "http://127.0.0.1:$url" || return 1
	done
	# It refuses everyone without a key, so any answer shows that it runs.
	reaches http://127.0.0.1:8789/mcp
}

[ -e "$release/.built" ] || build
caddy validate --adapter caddyfile --config "$release/hosting/Caddyfile" >/dev/null 2>&1 ||
	{ echo "Caddy does not accept hosting/Caddyfile, so nothing was changed." >&2; exit 1; }
activate "$release"
if ! answers; then
	if [ -d "$before" ] && [ "$before" != "$release" ]; then
		activate "$before"
		echo "Went back to $(basename "$before")." >&2
	fi
	exit 1
fi
echo "Sealary runs commit $commit."

find "$ROOT/releases" -mindepth 1 -maxdepth 1 -printf '%T@ %p\n' | sort -rn | tail -n +$((KEPT_VERSIONS + 1)) | cut -d' ' -f2- |
	while read -r old; do [ "$old" = "$release" ] || rm -rf "$old"; done
