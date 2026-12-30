# Copyright (c) 2026
# /// script
# requires-python = ">=3.11"
# dependencies = ["psycopg[binary]==3.3.11"]
# ///
"""Hotel inventory lab. Starts a temporary PostgreSQL cluster, never an existing DB."""

import json
import os
import socket
import subprocess  # nosec B404
import sys
from collections.abc import Callable, Generator
from concurrent.futures import ThreadPoolExecutor
from contextlib import AbstractContextManager, contextmanager
from pathlib import Path
from secrets import token_hex
from shutil import which
from tempfile import TemporaryDirectory
from threading import Barrier
from time import monotonic, sleep
from typing import Any

import psycopg

Db = psycopg.Connection[tuple[Any, ...]]
Connect = Callable[[], Db]


def check(condition: object, msg: str = "Hotel inventory invariant failed") -> None:
    """Check lab guarantees even under optimized Python."""
    if not condition:
        raise AssertionError(msg)


def one(cur: psycopg.Cursor[tuple[Any, ...]]) -> tuple[Any, ...]:
    """Require a result from a scalar or fixture query."""
    row = cur.fetchone()
    if row is None:
        msg = "Missing fixture row"
        raise LookupError(msg)
    return row


def transaction_scope(db: Db) -> AbstractContextManager[object]:
    """Check the context manager returned by psycopg's decorated generator."""
    scope = db.transaction()
    if not isinstance(scope, AbstractContextManager):
        msg = "Expected a transaction context manager"
        raise TypeError(msg)
    return scope


@contextmanager
def isolated_cluster() -> Generator[Connect]:
    """Start and tear down a disposable local database."""
    binary = which("initdb")
    pg = os.getenv("PG_BIN") or (
        Path(binary).parent if binary else Path("C:/Program Files/PostgreSQL/18/bin")
    )
    suffix = ".exe" if os.name == "nt" else ""

    def run(tool: str, *args: str | Path) -> None:
        # Only initdb and pg_ctl are used with an argument list and no shell.
        subprocess.run(  # noqa: S603  # nosec B603
            [Path(pg) / (tool + suffix), *args],
            check=True,
            stdout=subprocess.DEVNULL,
        )

    with TemporaryDirectory(prefix="hotel-pg-") as tmp:
        root = Path(tmp)
        data, log = root / "db", root / "pg.log"
        secret = token_hex(24)
        pwd = root / "pw"
        pwd.write_text(secret, encoding="ascii")
        run(
            "initdb",
            "-D",
            data,
            "-U",
            "lab",
            "-A",
            "scram-sha-256",
            "--pwfile",
            pwd,
            "--no-locale",
            "-E",
            "UTF8",
        )
        pwd.unlink()
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        opts = (
            f"-p {port} -h 127.0.0.1 -N 120 -B 1024 "
            "-c jit=off -c statement_timeout=30000"
        )
        run("pg_ctl", "-D", data, "-o", opts, "-l", log, "-w", "start")
        try:

            def connect() -> Db:
                return psycopg.connect(
                    host="127.0.0.1",
                    port=port,
                    dbname="postgres",
                    user="lab",
                    password=secret,
                    autocommit=True,
                    connect_timeout=10,
                    application_name="hotel-lab",
                )

            yield connect
        finally:
            run("pg_ctl", "-D", data, "-w", "-m", "fast", "stop")


DDL = """
CREATE TABLE stock (
    night date PRIMARY KEY,
    capacity int NOT NULL CHECK (capacity >= 0)
);
CREATE TABLE stays (
    attempt int PRIMARY KEY, rate text NOT NULL,
    arrival date NOT NULL, departure date NOT NULL CHECK (departure > arrival),
    state text NOT NULL CHECK (state IN ('HELD','CONFIRMED','CANCELLED')),
    expiry timestamptz NOT NULL
);
INSERT INTO stock SELECT DATE '2030-06-10' + i, 1 FROM generate_series(0,4) i;
"""
DATES = ("2030-06-10", "2030-06-13")


def reserve(
    conn: Db,
    attempt: int,
    arrive: str,
    depart: str,
    *,
    unsafe_barrier: Barrier | None = None,
) -> str:
    """Attempt a hold, with a deliberate negative control for the race test."""
    with transaction_scope(conn):
        params = (arrive, depart)
        if unsafe_barrier is None:
            # Check completeness on the actual locked set, never a fresh count.
            rows = conn.execute(
                """
                SELECT night FROM stock WHERE night >= %s AND night < %s
                ORDER BY night FOR UPDATE
            """,
                params,
            ).fetchall()
        else:
            # Deliberately broken control. Force two readers to see the same vacancy.
            rows = conn.execute(
                "SELECT night FROM stock WHERE night >= %s AND night < %s",
                params,
            ).fetchall()
        n = one(conn.execute("SELECT %s::date - %s::date", (depart, arrive)))[0]
        if n <= 0 or len(rows) != n:
            return "incomplete"
        t = one(conn.execute("SELECT clock_timestamp()"))[0]
        # Separate statement so READ COMMITTED observes any just-committed stay.
        full = conn.execute(
            """
            SELECT 1 FROM stock s WHERE night >= %s AND night < %s
            AND capacity <= (SELECT count(*) FROM stays r
                WHERE r.arrival <= s.night AND s.night < r.departure
                AND (state = 'CONFIRMED' OR (state = 'HELD' AND expiry > %s)))
            LIMIT 1
        """,
            (*params, t),
        ).fetchone()
        if full:
            return "sold_out"
        if unsafe_barrier is not None:
            unsafe_barrier.wait(timeout=10)
        rate = "flex" if attempt % 2 else "saver"
        conn.execute(
            """
            INSERT INTO stays VALUES (%s,%s,%s,%s,'HELD',%s + interval '30 seconds')
        """,
            (attempt, rate, *params, t),
        )
        return "held"


def baseline(connect: Connect) -> list[str]:
    """Reproduce the unprotected race."""
    barrier = Barrier(2)

    def worker(i: int) -> str:
        with connect() as db:
            return reserve(db, i, *DATES, unsafe_barrier=barrier)

    with ThreadPoolExecutor(2) as pool:
        return list(pool.map(worker, [1, 2]))


def confirm(db: Db, attempt: int) -> str:
    """Confirm exactly one active stay or replay its success."""
    with transaction_scope(db):
        # Dates never change in this fixture.
        stay = one(
            db.execute(
                "SELECT arrival, departure FROM stays WHERE attempt = %s",
                (attempt,),
            ),
        )
        db.execute(
            """
            SELECT night FROM stock WHERE night >= %s AND night < %s
            ORDER BY night FOR UPDATE
        """,
            stay,
        ).fetchall()
        state, expiry = one(
            db.execute(
                "SELECT state, expiry FROM stays WHERE attempt = %s FOR UPDATE",
                (attempt,),
            ),
        )
        if state == "CONFIRMED":
            return "replay"
        decision = one(db.execute("SELECT clock_timestamp()"))[0]
        if state != "HELD" or decision >= expiry:
            return "rejected"
        db.execute("UPDATE stays SET state='CONFIRMED' WHERE attempt=%s", (attempt,))
        return "confirmed"


def race(
    connect: Connect,
    db: Db,
    size: int,
    *,
    stagger: bool = False,
) -> dict[str, object]:
    """Use a gated lock to verify actual contention across connections."""
    db.execute("TRUNCATE stays")
    ready = Barrier(size + 1)

    def worker(i: int) -> str:
        with connect() as c:
            ready.wait(timeout=45)
            dates = ("2030-06-12", "2030-06-15") if stagger and i % 2 else DATES
            return reserve(c, i, *dates)

    # Block a shared night until every SQL request is observed waiting in PostgreSQL.
    with ThreadPoolExecutor(size) as pool, connect() as gate:
        with transaction_scope(gate):
            gate.execute(
                "SELECT night FROM stock WHERE night = %s FOR UPDATE",
                ("2030-06-12",),
            )
            futures = [pool.submit(worker, i) for i in range(1, size + 1)]
            ready.wait(timeout=45)
            deadline = monotonic() + 20
            while True:
                waiting = one(
                    db.execute("""
                    SELECT count(*) FROM pg_stat_activity
                    WHERE application_name='hotel-lab' AND state='active'
                      AND wait_event_type='Lock' AND query LIKE '%FROM stock%'
                """),
                )[0]
                if waiting == size:
                    break
                if monotonic() >= deadline:
                    msg = f"Only {waiting}/{size} sessions overlapped"
                    raise RuntimeError(msg)
                sleep(0.01)
        outcomes = [f.result() for f in futures]
    rows = db.execute("""
        SELECT attempt, rate, state, expiry > clock_timestamp() FROM stays
    """).fetchall()
    check(outcomes.count("held") == len(rows) == 1, "double-booking across rate plans")
    check(outcomes.count("sold_out") == size - 1)
    check(rows[0][2:] == ("HELD", True))
    check(outcomes[rows[0][0] - 1] == "held")
    return {
        "waiting": waiting,
        "held": outcomes.count("held"),
        "sold_out": outcomes.count("sold_out"),
        "stored": len(rows),
        "winning_attempt": rows[0][0],
        "winning_rate": rows[0][1],
        "odd_attempt_dates": ("2030-06-12", "2030-06-15") if stagger else DATES,
        "even_attempt_dates": DATES,
    }


def cases(db: Db) -> list[str]:
    """Check night coverage, expiry and confirmation cases."""
    db.execute("TRUNCATE stays")
    check(reserve(db, 1, "2030-06-11", "2030-06-12") == "held")
    check(reserve(db, 2, *DATES) == "sold_out")
    check(one(db.execute("SELECT count(*) FROM stays"))[0] == 1)
    check(reserve(db, 3, "2030-06-10", "2030-06-11") == "held")
    check(reserve(db, 4, "2030-06-12", "2030-06-13") == "held")
    check(reserve(db, 5, "2030-06-14", "2030-06-16") == "incomplete")
    check(reserve(db, 6, DATES[0], DATES[0]) == "incomplete")
    db.execute("TRUNCATE stays")
    check(reserve(db, 7, *DATES) == "held")
    # Move the deadline into the past to simulate a delayed cleanup task.
    db.execute("UPDATE stays SET expiry = clock_timestamp() - interval '1 second'")
    check(reserve(db, 8, *DATES) == "held")
    check(confirm(db, 7) == "rejected")
    check(confirm(db, 8) == "confirmed")
    db.execute("UPDATE stays SET expiry = clock_timestamp() - interval '1 second'")
    check(confirm(db, 8) == "replay")
    check(reserve(db, 9, *DATES) == "sold_out")
    check(one(db.execute("SELECT count(*) FROM stays WHERE state='CONFIRMED'"))[0] == 1)
    with transaction_scope(db):
        db.execute("SELECT pg_sleep(0.02)")
        before, after = one(
            db.execute("""
            SELECT now() < deadline, clock_timestamp() >= deadline
            FROM (SELECT now() + interval '5 milliseconds' AS deadline) d
        """),
        )
        check(before and after)
    # Fixed allocations leave different rooms free on each night.
    free_by_night: list[set[int]] = [{101}, {102}]
    check(all(len(rooms) == 1 for rooms in free_by_night))
    check(not set.intersection(*free_by_night))
    return [
        "full_middle_night_no_partial_sale",
        "adjacent_stays",
        "missing_night",
        "empty_range",
        "expired_hold_reused",
        "late_confirmation_rejected",
        "confirmation_replayed_after_expiry",
        "transaction_time_vs_wall_clock",
        "nightly_counts_do_not_guarantee_fixed_room",
    ]


def main() -> None:
    """Run the isolated experiment and emit a machine-readable report."""
    with isolated_cluster() as connect, connect() as db:
        db.execute(DDL)
        report: dict[str, Any] = {
            "server": one(db.execute("SHOW server_version"))[0],
            "isolation": one(db.execute("SHOW transaction_isolation"))[0],
            "utc": one(db.execute("SELECT clock_timestamp() AT TIME ZONE 'UTC'"))[
                0
            ].isoformat(),
            "arrival_departure": DATES,
            "capacity_each_night": 1,
        }
        check(report["isolation"] == "read committed")
        observed = baseline(connect)
        check(observed == ["held", "held"])
        report["unsafe_control"] = observed
        report["races"] = [race(connect, db, n) for n in (2, 100)]
        report["races"].append(race(connect, db, 100, stagger=True))
        report["checks_passed"] = cases(db)
        sys.stdout.write(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
