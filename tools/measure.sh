#!/bin/bash
# Cold and warm open times through the test page, driven with the agent browser (ardia).
# Cold = a URL prefix the browser has never seen (/c<random>/...), so nothing is cached.
# Warm = the same URL loaded again right after.
# Usage: tools/measure.sh [host:port] [runs]
HOST="${1:-macmini-de-franco:8461}"
RUNS="${2:-3}"
a() { ardia browse --session exp-office "$@"; }
wait_ready() {
  for _ in $(seq 1 60); do
    r=$(a eval 'window.testState && window.testState.ready ? JSON.stringify({readyAt: window.testState.readyAt, openToReady: window.testState.readyFromParent, editor: window.testState.lastReady}) : ""' 2>/dev/null | tail -1)
    if [ -n "$r" ] && [ "$r" != '""' ]; then echo "$r"; return; fi
    sleep 0.5
  done
  echo "timeout"
}
for kind in cell word; do
  for i in $(seq 1 "$RUNS"); do
    p="c$RANDOM$RANDOM"
    curl -s "http://$HOST/__stats/reset" >/dev/null
    a open "http://$HOST/$p/test-parent.html?file=$kind" >/dev/null
    echo "$kind cold #$i: $(wait_ready) transferred: $(curl -s "http://$HOST/__stats")"
    curl -s "http://$HOST/__stats/reset" >/dev/null
    a open "http://$HOST/$p/test-parent.html?file=$kind" >/dev/null
    echo "$kind warm #$i: $(wait_ready) transferred: $(curl -s "http://$HOST/__stats")"
  done
done
