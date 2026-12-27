#!/usr/bin/env bash
# Try setup_server.sh in a throwaway container with a real SSH server: ./deploy/test_setup.sh
set -euo pipefail
cd "$(dirname "$0")"
docker run --rm -i -v "$PWD:/deploy:ro" ubuntu:24.04 bash -s <<'IN'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get -qq update >/dev/null
apt-get -qq install -y apache2 rsync openssh-server curl iproute2 >/dev/null 2>&1
u=texasvotes-deploy; home=/home/$u; web=/var/www/texasvotes
pass() { echo "ok: $*"; }
die() { echo "FAILED: $*"; exit 1; }
printf '#!/bin/sh\nexec apachectl graceful\n' > /usr/local/bin/systemctl; chmod +x /usr/local/bin/systemctl
ssh-keygen -q -t ed25519 -N '' -f /root/k
export KEY_FROM=/root/k.pub
apachectl start 2>/dev/null; mkdir -p /run/sshd; /usr/sbin/sshd
opts='ssh -i /root/k -o StrictHostKeyChecking=no -o LogLevel=ERROR'

cp /usr/bin/rrsync /root/rrsync; sed -i 's/-munge/-gone/g' /usr/bin/rrsync
if /deploy/setup_server.sh >/tmp/log 2>&1; then die "ran without -munge"; fi
grep -q 'no -munge' /tmp/log || { cat /tmp/log; die "wrong reason"; }
if id $u >/dev/null 2>&1; then die "changed the server before failing"; fi
pass "stops before any change when rrsync lacks -munge"
cp /root/rrsync /usr/bin/rrsync

for n in 1 2; do /deploy/setup_server.sh >/tmp/log 2>&1 || { cat /tmp/log; die "run $n"; }; done
pass "runs twice"
[ "$(stat -c %U:%a $home $home/.ssh $home/.ssh/authorized_keys | xargs)" = "root:750 root:750 root:640" ] || die "owners"
as() { su -s /bin/sh "$u" -c "$1" 2>/dev/null; }
if as "mv $home/.ssh $home/x"; then die "moved .ssh"; fi
if as "echo x >> $home/.ssh/authorized_keys"; then die "wrote the key file"; fi
if as "echo x > $home/.bashrc"; then die "wrote a startup file"; fi
pass "the deploy user cannot swap or change its key or startup files"
mkdir /root/up; echo hi > /root/up/ok.txt; ln -s /etc/passwd /root/up/leak
rsync -rlt -e "$opts" /root/up/ $u@localhost:/ </dev/null
[ "$(cat $web/ok.txt)" = hi ] || die "upload"
[ ! -e $web/leak ] || die "symlink survived"
pass "uploads work, and symlinks are disarmed"
if $opts $u@localhost id </dev/null 2>/dev/null; then die "got a shell"; fi
pass "no shell"
mv $home/.ssh $home/real; ln -s $home/real $home/.ssh
if /deploy/setup_server.sh >/tmp/log 2>&1; then die "followed a symlink"; fi
pass "refuses a symlinked .ssh"
echo "all passed"
IN
