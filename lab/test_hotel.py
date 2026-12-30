# Copyright (c) 2026
"""Exercise the full isolated laboratory as a pytest scenario."""

import json

import pytest

from lab.hotel_race import check, main


def test_real_cluster(capsys: pytest.CaptureFixture[str]) -> None:
    """Validate the recorded outcomes of all three races."""
    main()
    result = json.loads(capsys.readouterr().out)
    check(result["unsafe_control"] == ["held", "held"])
    check(
        [(r["waiting"], r["held"], r["sold_out"], r["stored"]) for r in result["races"]]
        == [(2, 1, 1, 1), (100, 1, 99, 1), (100, 1, 99, 1)],
    )
    expected_checks = 9
    check(len(result["checks_passed"]) == expected_checks)
