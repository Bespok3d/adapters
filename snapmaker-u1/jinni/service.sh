#!/bin/sh
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Managed-service init script template for the Snapmaker U1 (SysV / start-stop-daemon).
# The jinni fills the __SENTINELS__ per service before placing the script. Edit this file as the
# shell script it is; the sentinels are the only thing substituted.
PIDFILE=__PIDFILE__
LOG=__LOG__
# The user the service runs as; empty runs it as root.
RUNAS=__RUNAS__

# start-stop-daemon writes the pidfile as root, then drops to RUNAS before the shell opens the log
# for appending, so a non-root service needs the log made and handed to it first. On a printer whose
# tree the boot has not yet handed back to root, the log folder is still writable by the Klipper
# user, so a link planted there is removed and never followed as root.
give_log_to_runas() {
    [ -n "$RUNAS" ] || return 0
    [ ! -L "$LOG" ] || rm -f "$LOG"
    : >>"$LOG" && chown -h "$RUNAS" "$LOG"
}

# The home folder /etc/passwd gives RUNAS. Read with shell builtins only, so it needs no tool the
# printer may lack.
runas_home() {
    # The test after || still reads a last line that has no newline at its end.
    while IFS=: read -r account _password _uid _gid _gecos home _shell || [ -n "$account" ]; do
        if [ "$account" = "$RUNAS" ]; then
            echo "$home"
            return 0
        fi
    done </etc/passwd
    return 1
}

# start-stop-daemon -c changes the user but keeps root's environment, so a non-root service would
# still look for its files in root's home. It gets the HOME, USER and LOGNAME of the user it runs as.
take_runas_identity() {
    [ -n "$RUNAS" ] || return 0
    RUNAS_HOME=$(runas_home) || return 1
    [ -n "$RUNAS_HOME" ] || return 1
    export HOME="$RUNAS_HOME" USER="$RUNAS" LOGNAME="$RUNAS"
}

# The run folder is root's, but a printer whose tree the boot has not yet handed back to root may
# hold a link the Klipper user planted as the pidfile. Read through it, a live pid there would keep
# the service from starting, and a stop would kill that process as root; so it goes first.
drop_linked_pidfile() {
    [ ! -L "$PIDFILE" ] || rm -f "$PIDFILE"
}

start() {
    drop_linked_pidfile
    if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
        echo "__NAME__: already running"
        return 0
    fi
    printf "Starting __NAME__: "
    if ! give_log_to_runas || ! take_runas_identity; then
        echo "FAIL"
        return 1
    fi
    # The service is not running, so whatever sits at the pidfile is stale and goes before root
    # writes it.
    rm -f "$PIDFILE"
    # Unquoted on purpose: an empty RUNAS adds no word, a set one adds the two words -c and the user.
    start-stop-daemon -S -b -m -p "$PIDFILE" ${RUNAS:+-c "$RUNAS"} -x /bin/sh -- -c "exec __EXEC__ >>$LOG 2>&1"
    echo "OK"
}

stop() {
    drop_linked_pidfile
    printf "Stopping __NAME__: "
    start-stop-daemon -K -q -p "$PIDFILE" 2>/dev/null || true
    rm -f "$PIDFILE"
    echo "OK"
}

status() {
    drop_linked_pidfile
    if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
        echo "__NAME__: running (pid $(cat "$PIDFILE"))"
    else
        echo "__NAME__: stopped"
    fi
}

case "$1" in
    start)          start ;;
    stop)           stop ;;
    restart|reload) stop; sleep 1; start ;;
    status)         status ;;
    *)              echo "Usage: $0 {start|stop|restart|status}"; exit 1 ;;
esac

exit 0
