#!/bin/sh
# Runs the Maestro flows in mobile/<app> (default sched-app) on the running emulator or simulator.
# Maestro passes shell variables that start with MAESTRO_ to the flows, so the account for mobile/login goes in that way
# (not as a command-line argument, which other processes can read). The other folders get no account.
set -e
cd "$(dirname "$0")/.."
export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
export MAESTRO_CLI_NO_ANALYTICS=1
app="${1:-sched-app}"
[ $# -gt 0 ] && shift
# The QA event on production the Sched app flows open (public, so the app's search finds it), and what they expect in it.
# Any of these can be set in the shell to point the flows somewhere else.
export MAESTRO_EVENT="${MAESTRO_EVENT:-QA ENG-2240 copy}" MAESTRO_ATTENDEE="${MAESTRO_ATTENDEE:-silvina}"
# What the Android flows type in the event search (the full name finds nothing there since 2026-12-09).
export MAESTRO_EVENT_SEARCH="${MAESTRO_EVENT_SEARCH:-QA ENG-2240}"
export MAESTRO_SESSION="${MAESTRO_SESSION:-qa mobile session}" MAESTRO_SPEAKER="${MAESTRO_SPEAKER:-Ana Alpha}"
# When MAESTRO_SESSION starts, as the session page shows it (APP-09), and another session found by one word of its title
# (APP-07). Change them together with the event's data.
export MAESTRO_SESSION_DAY="${MAESTRO_SESSION_DAY:-Sunday}" MAESTRO_SESSION_DATE="${MAESTRO_SESSION_DATE:-January 24, 2027}"
export MAESTRO_SESSION_START="${MAESTRO_SESSION_START:-9:00}"
# The event's speakers in the web's order (REG-225): the featured one first, then by last name.
export MAESTRO_SPEAKER_ORDER_1="${MAESTRO_SPEAKER_ORDER_1:-Ana Alpha}" MAESTRO_SPEAKER_ORDER_2="${MAESTRO_SPEAKER_ORDER_2:-Bruno Bravo}"
export MAESTRO_SPEAKER_ORDER_3="${MAESTRO_SPEAKER_ORDER_3:-Carla Charlie}" MAESTRO_SPEAKER_ORDER_4="${MAESTRO_SPEAKER_ORDER_4:-Dario Delta}"
# MAESTRO_SESSION's description (APP-09), added in the editor on 2026-11-17.
export MAESTRO_SESSION_DESCRIPTION="${MAESTRO_SESSION_DESCRIPTION:-QA session for the mobile app checks.}"
export MAESTRO_OTHER_SESSION="${MAESTRO_OTHER_SESSION:-qaengf6app}" MAESTRO_OTHER_SESSION_WORD="${MAESTRO_OTHER_SESSION_WORD:-qaengf6app}"
# mobile/login logs the QA account in, so only that folder gets it from .env (SCHED_EMAIL, SCHED_PASSWORD). Run it
# yourself; the logged-in flows (mobile/sched-app-logged-in: APP-08; APP-11 needs a session that has started) won't clear the
# app, so the login stays. Only those two keys are read: .env isn't run as a script.
env_value() { sed -n "s/^$1=//p" .env | tail -n 1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"; }
if [ "$app" = login ]; then
  SCHED_EMAIL=$(env_value SCHED_EMAIL) SCHED_PASSWORD=$(env_value SCHED_PASSWORD)
  if [ -z "$SCHED_EMAIL" ] || [ -z "$SCHED_PASSWORD" ]; then
    echo "mobile/login needs SCHED_EMAIL and SCHED_PASSWORD in .env (the QA account that logs in to the app)." >&2
    exit 1
  fi
  export MAESTRO_SCHED_EMAIL="$SCHED_EMAIL" MAESTRO_SCHED_PASSWORD="$SCHED_PASSWORD"
fi
# The app to open: Sched Dev on iOS (Diego's simulator build), the Sched app on Android. The platform comes from
# --platform (or --platform=), as Maestro reads it; without it, iOS.
platform=ios prev=
for arg in "$@"; do
  case "$arg" in --platform=*) platform="${arg#--platform=}" ;; esac
  [ "$prev" = --platform ] && platform="$arg"
  prev="$arg"
done
case "$app" in
  sched-app|login|sched-app-logged-in|sched-app-dark|sched-app-large-text)
    if [ "$platform" = android ]; then default_app=com.sched; else default_app=com.sched.attendeeappbeta; fi
    export MAESTRO_APP_ID="${MAESTRO_APP_ID:-$default_app}" ;;
  # Sched Count-β, Diego's simulator build (iOS only). It's logged in by hand once; the flows never clear it.
  sched-count)
    export MAESTRO_APP_ID="${MAESTRO_APP_ID:-com.sched.checkinbeta}" ;;
esac
mkdir -p mobile/results
maestro=$(command -v maestro || echo "$HOME/.maestro/maestro/bin/maestro")
# mobile/sched-app-dark (APP-15) runs with the device in dark mode, which Maestro can't switch: turn it on here and back
# to light when the run ends, whatever the result.
# mobile/sched-app-large-text runs with the device's font at its largest (Android font scale 2.0, the emulator's
# "Largest"; iOS accessibility-extra-extra-extra-large): set here and put back to the device's own size when the run ends.
adb=$(command -v adb || echo "$HOME/Library/Android/sdk/platform-tools/adb")
if [ "$app" = sched-app-dark ] || [ "$app" = sched-app-large-text ]; then
  if [ "$app" = sched-app-dark ] && [ "$platform" = android ]; then
    "$adb" shell cmd uimode night yes >/dev/null
    trap '"$adb" shell cmd uimode night no >/dev/null' EXIT
  elif [ "$app" = sched-app-dark ]; then
    xcrun simctl ui booted appearance dark
    trap 'xcrun simctl ui booted appearance light' EXIT
  elif [ "$platform" = android ]; then
    font_scale=$("$adb" shell settings get system font_scale | tr -d '\r')
    case "$font_scale" in ''|null) font_scale=1.0 ;; esac
    "$adb" shell settings put system font_scale 2.0
    trap '"$adb" shell settings put system font_scale "$font_scale"' EXIT
  else
    content_size=$(xcrun simctl ui booted content_size)
    xcrun simctl ui booted content_size accessibility-extra-extra-extra-large
    trap 'xcrun simctl ui booted content_size "$content_size"' EXIT
  fi
  status=0
  "$maestro" test --format junit --output "mobile/results/$app.xml" "$@" "mobile/$app" || status=$?
  exit $status
fi
if [ "$app" != login ]; then
  exec "$maestro" test --format junit --output "mobile/results/$app.xml" "$@" "mobile/$app"
fi
# Maestro keeps each run's logs and commands in ~/.maestro/tests, and for the login those can hold the typed password.
# After the login run, delete them and keep only the screenshots (the password field shows dots).
marker=$(mktemp)
status=0
"$maestro" test --format junit --output "mobile/results/$app.xml" "$@" "mobile/$app" || status=$?
find "$HOME/.maestro/tests" -mindepth 1 -maxdepth 1 -type d -newer "$marker" | while read -r run; do
  find "$run" -type f ! -name '*.png' -delete
done
rm -f "$marker"
exit $status
