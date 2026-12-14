#!/bin/bash
# Installiert FactGrid Query unter https://factgrid-tools.geschichte.uni-halle.de/sparql/
#
# Vorher als normaler Benutzer bauen:   cd /home/anmca/factgrid_query && npx grunt clean only_build
# Dann als root ausfuehren:             sudo bash deploy/factgrid-tools/deploy.sh
#
# - kopiert build/ nach /var/www/sparql (mit custom-config.json fuer diese Adresse),
# - installiert /etc/nginx/snippets/factgrid-sparql.conf und
#   /etc/nginx/conf.d/factgrid-sparql-ratelimit.conf (Ratenbegrenzung fuer /sparql/shorten),
# - bindet das Snippet einmalig im 443-Server-Block von sites-available/test.conf ein
#   (vorher Sicherungskopie; bei Fehler in nginx -t wird sie zurueckgespielt),
# - laedt nginx neu.
# Erneut ausfuehren nach jedem neuen Build; test.conf wird dann nicht mehr angefasst.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
BUILD="$REPO/build"
TARGET=/var/www/sparql
SNIPPET=/etc/nginx/snippets/factgrid-sparql.conf
RATELIMIT=/etc/nginx/conf.d/factgrid-sparql-ratelimit.conf
SITE=/etc/nginx/sites-available/test.conf
ANCHOR='    # Tool-Uebersicht (statische Landing-Page).'
INCLUDE='    include snippets/factgrid-sparql.conf;'

if [ "$(id -u)" -ne 0 ]; then
	echo "Bitte mit sudo ausfuehren." >&2
	exit 1
fi
if [ ! -f "$BUILD/index.html" ]; then
	echo "Kein Build gefunden ($BUILD/index.html). Erst bauen: npx grunt clean only_build" >&2
	exit 1
fi

# 1. Dateien: erst neben das Ziel kopieren, dann austauschen (kein halber Stand online)
rm -rf "$TARGET.new"
cp -r "$BUILD" "$TARGET.new"
cp "$HERE/custom-config.json" "$TARGET.new/custom-config.json"
chown -R root:root "$TARGET.new"
find "$TARGET.new" -type d -exec chmod 755 {} +
find "$TARGET.new" -type f -exec chmod 644 {} +
if [ -d "$TARGET" ]; then
	rm -rf "$TARGET.old"
	mv "$TARGET" "$TARGET.old"
fi
mv "$TARGET.new" "$TARGET"
rm -rf "$TARGET.old"
echo "Dateien installiert: $TARGET"

# 2. nginx-Snippet und Ratenbegrenzung (vorherige Fassungen werden bei einem Fehler zurueckgespielt)
BACKUP=""
SNIPPET_BACKUP=""
RATELIMIT_NEW=""
restore_site() {
	if [ -n "$RATELIMIT_NEW" ]; then
		rm -f "$RATELIMIT"
		echo "Fehler: $RATELIMIT wurde wieder entfernt." >&2
	fi
	if [ -n "$SNIPPET_BACKUP" ] && [ -f "$SNIPPET_BACKUP" ]; then
		cp -p "$SNIPPET_BACKUP" "$SNIPPET"
		echo "Fehler: $SNIPPET wurde zurueckgesetzt." >&2
	fi
	if [ -n "$BACKUP" ] && [ -f "$BACKUP" ]; then
		cp -p "$BACKUP" "$SITE"
		echo "Fehler: $SITE wurde aus $BACKUP zurueckgesetzt." >&2
	fi
	echo "nginx wurde nicht neu geladen." >&2
}
trap restore_site ERR

if [ -f "$SNIPPET" ] && ! cmp -s "$HERE/nginx-sparql.conf" "$SNIPPET"; then
	SNIPPET_BACKUP="$SNIPPET.bak-$(date +%Y%m%d-%H%M%S)"
	cp -p "$SNIPPET" "$SNIPPET_BACKUP"
fi
install -m 644 -o root -g root "$HERE/nginx-sparql.conf" "$SNIPPET"
echo "Snippet installiert: $SNIPPET"

if [ ! -f "$RATELIMIT" ]; then
	RATELIMIT_NEW=1
fi
install -m 644 -o root -g root "$HERE/factgrid-sparql-ratelimit.conf" "$RATELIMIT"
echo "Ratenbegrenzung installiert: $RATELIMIT"

# 3. Snippet einmalig in test.conf einbinden
if ! grep -qF "$INCLUDE" "$SITE"; then
	if [ "$(grep -cxF "$ANCHOR" "$SITE")" -ne 1 ]; then
		echo "Einfuegestelle in $SITE nicht eindeutig gefunden. Bitte von Hand im 443-Server-Block ergaenzen:" >&2
		echo "$INCLUDE" >&2
		exit 1
	fi
	BACKUP="$SITE.bak-$(date +%Y%m%d-%H%M%S)"
	cp -p "$SITE" "$BACKUP"
	TMP="$(mktemp)"
	awk -v anchor="$ANCHOR" -v incline="$INCLUDE" '
		$0 == anchor { print "    # --- FactGrid Query (/sparql/), siehe snippets/factgrid-sparql.conf ---"; print incline; print "" }
		{ print }
	' "$BACKUP" > "$TMP"
	# Plausibilitaet: genau drei Zeilen mehr und die Einbindung genau einmal
	if [ "$(wc -l < "$TMP")" -ne $(( $(wc -l < "$BACKUP") + 3 )) ] || [ "$(grep -cxF "$INCLUDE" "$TMP")" -ne 1 ]; then
		rm -f "$TMP"
		echo "Unerwartetes Ergebnis beim Einfuegen, $SITE bleibt unveraendert." >&2
		exit 1
	fi
	cat "$TMP" > "$SITE"
	rm -f "$TMP"
	echo "Eingebunden in $SITE (Sicherung: $BACKUP)"
fi

# 4. pruefen und neu laden (bei Fehler setzt der ERR-Trap test.conf zurueck)
nginx -t
systemctl reload nginx
trap - ERR
echo "nginx neu geladen."

sleep 1
curl -s -o /dev/null -w "https://factgrid-tools.geschichte.uni-halle.de/sparql/ -> HTTP %{http_code}\n" \
	https://factgrid-tools.geschichte.uni-halle.de/sparql/ || true
