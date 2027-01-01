#!/bin/bash
# Mount Windows B: (\\192.168.50.1\Movies) at /mnt/b once the mapped
# drive is visible to WSL. An fstab line fails at WSL startup because
# mapped network drives are not always present yet:
# "special device B:\ does not exist".
#
# Install:
#   sudo install -m 755 scripts/mount-windows-movies.sh /usr/local/sbin/mount-windows-movies.sh
# Ensure /etc/wsl.conf [boot] command runs scripts/mount-windows-shares.sh
# (see README).
set -u
DEST=/mnt/b
SRC="B:\\"
OPTS="rw,noatime,uid=1000,gid=1000"
mkdir -p "$DEST"
if findmnt -n "$DEST" >/dev/null 2>&1; then
  # Replace a stale/broken mount.
  if ls "$DEST" >/dev/null 2>&1; then
    exit 0
  fi
  umount "$DEST" >/dev/null 2>&1 || umount -l "$DEST" >/dev/null 2>&1 || true
fi
tries="${1:-45}"
for i in $(seq 1 "$tries"); do
  if mount -t drvfs "$SRC" "$DEST" -o "$OPTS"; then
    exit 0
  fi
  sleep 1
done
echo "Timed out waiting for $SRC" >&2
exit 1
