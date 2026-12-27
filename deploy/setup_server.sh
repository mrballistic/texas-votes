#!/usr/bin/env bash
# One-time server setup. Copy the deploy folder to the server and run this there as root:
#   sudo ./setup_server.sh
# Safe to run again. It creates one user, one web folder and one Apache site, and reloads
# Apache only if the whole configuration still passes. It never requests a certificate.
set -euo pipefail

name=texasvotes
host=texasvotes.mrballistic.com
root=/var/www/$name
user=$name-deploy
site=/etc/apache2/sites-available/$name.conf
key_from=${KEY_FROM:-/home/voltline-deploy/.ssh/authorized_keys}
here=$(cd "$(dirname "$0")" && pwd)

fail() { echo "error: $*" >&2; exit 1; }
status() { curl -sI -o /dev/null -m 15 -w '%{http_code}' https://mrballistic.com/ || true; }

[ "$(id -u)" = 0 ] || fail "run this with sudo"
[ -x /usr/bin/rrsync ] || fail "/usr/bin/rrsync is missing (it comes with the rsync package)"
# -munge disarms uploaded symlinks.
grep -q -- '-munge' /usr/bin/rrsync || fail "this rrsync has no -munge option; update the rsync package. Nothing was changed"
listeners=$(ss -ltnp '( sport = :80 or sport = :443 )' | tail -n +2)
grep -q apache2 <<<"$listeners" || fail "Apache is not listening on ports 80 and 443; nothing was changed"
! grep -vq apache2 <<<"$listeners" || fail "something besides Apache holds port 80 or 443; nothing was changed: $listeners"
apachectl configtest 2>/dev/null || fail "Apache's configuration is already failing its own test; nothing was changed"
key=$(grep -oE '(ssh-ed25519|ssh-rsa|ecdsa-sha2-[a-z0-9]+) [A-Za-z0-9+/=]+' "$key_from" | head -n 1) || true
[ -n "$key" ] || fail "no public key found in $key_from; set KEY_FROM to a file that has one"
before=$(status)

# The deploy user has no sudo, and its key can only copy files into the web folder.
# Root owns the user's home and key file, so nothing running as that user can swap or loosen them.
home=/home/$user
id "$user" >/dev/null 2>&1 || useradd -r -M -d "$home" -s /bin/bash "$user"
for dir in "$home" "$home/.ssh"; do
  [ ! -L "$dir" ] || fail "$dir is a symlink; look into that first"
  install -d -o root -g "$user" -m 750 "$dir"
done
install -d -o "$user" -g "$user" -m 755 "$root"
draft=$(mktemp)
printf 'restrict,command="/usr/bin/rrsync -munge %s" %s github-actions-deploy\n' "$root" "$key" > "$draft"
chown "root:$user" "$draft"
chmod 640 "$draft"
mv -fT "$draft" "$home/.ssh/authorized_keys"

backup=
if [ -f "$site" ]; then
  backup=$site.bak-$(date -u +%Y%m%dT%H%M%SZ)
  cp -p "$site" "$backup"
fi
install -m 644 "$here/$name.conf" "$site"
a2enmod -q rewrite headers deflate ssl
a2ensite -q "$name"
if ! apachectl configtest; then
  if [ -n "$backup" ]; then cp -p "$backup" "$site"; else a2dissite -q "$name"; fi
  apachectl configtest || true
  fail "the new site failed Apache's test, so it was undone and Apache was not reloaded"
fi
systemctl reload apache2
sleep 2
after=$(status)
[ "$before" = "$after" ] || fail "mrballistic.com answered $before before and $after now; check it"

echo "Done. mrballistic.com still answers $after."
if [ -f "/etc/letsencrypt/live/$host/fullchain.pem" ]; then
  echo "HTTPS is on for $host."
else
  echo "HTTPS needs a certificate. This gets one, and reloads Apache now and after every renewal:"
  echo "  sudo certbot certonly --webroot -w $root -d $host --deploy-hook 'systemctl reload apache2'"
fi
