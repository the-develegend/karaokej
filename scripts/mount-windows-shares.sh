#!/bin/bash
# Boot helper: mapped Windows drives are often missing until later in startup.
set -u
/usr/local/sbin/mount-windows-audio.sh &
audio_pid=$!
/usr/local/sbin/mount-windows-movies.sh &
movies_pid=$!
audio_status=0
movies_status=0
wait "$audio_pid" || audio_status=$?
wait "$movies_pid" || movies_status=$?
if [ "$audio_status" -ne 0 ] || [ "$movies_status" -ne 0 ]; then
  exit 1
fi
exit 0
