import re


def curly(text: str) -> str:
    """Replace straight quotation marks and apostrophes with typographic ones."""
    text = re.sub(r'(^|[\s(])"', r"\1“", text).replace('"', "”")
    return re.sub(r"(^|[\s(“])'", r"\1‘", text).replace("'", "’")
