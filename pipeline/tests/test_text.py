import pytest

from txvotes.text import curly


@pytest.mark.parametrize(
    ("plain", "expected"),
    [
        ("Beto O'Rourke", "Beto O’Rourke"),
        ('Richard "Kinky" Friedman', "Richard “Kinky” Friedman"),
        ("C.W. 'Cy' Minett", "C.W. ‘Cy’ Minett"),
        ('Robert ("Bob") Krueger', "Robert (“Bob”) Krueger"),
        ("Beto O’Rourke", "Beto O’Rourke"),
    ],
)
def test_curly(plain: str, expected: str) -> None:
    assert curly(plain) == expected
