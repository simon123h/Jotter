"""Domain and application exceptions for Jotter."""


class DomainException(Exception):
    """Base exception for all domain business rule violations."""

    pass


class EntityNotFoundError(DomainException):
    """Raised when an aggregate root or entity cannot be found."""

    pass


class ValidationError(DomainException):
    """Raised when invariant or value object validation fails."""

    pass


class TaskOperationError(DomainException):
    """Raised when an illegal task transition occurs."""

    pass


class TaskConflictError(DomainException):
    """Raised when a task's notes changed on disk since the client loaded them."""

    def __init__(self, message: str, remote_task: object) -> None:
        super().__init__(message)
        self.remote_task = remote_task
