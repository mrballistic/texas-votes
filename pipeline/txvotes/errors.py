class StageError(Exception):
    """A stage failed in a way the CLI reports with a specific exit code."""

    def __init__(self, exit_code: int, message: str) -> None:
        super().__init__(message)
        self.exit_code = exit_code
        self.message = message
