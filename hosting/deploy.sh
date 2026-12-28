#!/bin/bash
# Puts a commit of /opt/sealary/repo.git on the site: deploy.sh [commit], by default the newest one of main. A version that
# was built before is only switched to. When a part does not start or answer, the version from before comes back.
set -euo pipefail

ROOT=/opt/sealary
BUILDER=sealary-build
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

# Takes away the units that version $1 has and version $2 does not.
remove_units() {
	local file
	[ -d "$1/hosting/systemd" ] || return 0
	while read -r file; do
		[ ! -e "$2/hosting/systemd/$file" ] || continue
		[ "${file##*.}" != service ] || systemctl disable --now --quiet "$file" || true
		rm -f "/etc/systemd/system/$file" || return 1
	done < <(cd "$1/hosting/systemd" && find . -type f -printf '%P\n')
}

# The commands are chained, because "set -e" does nothing inside a condition.
activate() {
	local from units caddy=same dropin=caddy.service.d/sealary.conf
	from=$(readlink -e "$ROOT/current" || true)
	units=("$1"/hosting/systemd/sealary-*.service)
	cmp -s "$1/hosting/Caddyfile" /etc/caddy/Caddyfile &&
		cmp -s "$1/hosting/systemd/$dropin" "/etc/systemd/system/$dropin" &&
		systemctl is-active --quiet caddy || caddy=changed
	ln -sfn "$1" "$ROOT/current.new" &&
		mv -T "$ROOT/current.new" "$ROOT/current" &&
		remove_units "$from" "$1" &&
		cp -r "$1/hosting/systemd/." /etc/systemd/system/ &&
		systemctl daemon-reload &&
		systemctl enable --quiet "${units[@]##*/}" &&
		systemctl restart "${units[@]##*/}" &&
		install -m 644 "$1/hosting/Caddyfile" /etc/caddy/Caddyfile &&
		{ [ "$caddy" = same ] || systemctl restart caddy; }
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
	reaches http://127.0.0.1:8789/mcp || return 1
	# The same parts as visitors reach them, through Caddy on this server.
	for url in api/indexer/health api/keeper/health api/relayer/health ""; do
		reaches --fail --connect-to ::127.0.0.1: "$SITE_URL/$url" || return 1
	done
}

[ -e "$release/.built" ] || build
SITE_URL=$(. "$release/hosting/web.env" && echo "$SITE_URL")
caddy validate --adapter caddyfile --config "$release/hosting/Caddyfile" >/dev/null 2>&1 ||
	{ echo "Caddy does not accept hosting/Caddyfile, so nothing was changed." >&2; exit 1; }
if ! { activate "$release" && answers; }; then
	echo "Commit $commit does not run." >&2
	if [ -d "$before" ] && [ "$before" != "$release" ]; then
		if activate "$before" && answers; then
			echo "Went back to $(basename "$before")." >&2
		else
			echo "The version before, $(basename "$before"), does not run either." >&2
		fi
	fi
	exit 1
fi
echo "Sealary runs commit $commit."

# Unfinished builds go. Of the others, those that were put on the site last stay, and always the one from before.
touch "$release"
for version in "$ROOT"/releases/*; do
	[ -e "$version/.built" ] || rm -rf "$version"
done
find "$ROOT/releases" -mindepth 1 -maxdepth 1 -printf '%T@ %p\n' | sort -rn | tail -n +$((KEPT_VERSIONS + 1)) | cut -d' ' -f2- |
	while read -r old; do [ "$old" = "$release" ] || [ "$old" = "$before" ] || rm -rf "$old"; done
