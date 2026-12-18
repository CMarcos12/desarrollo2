from collections import deque
class ValidationError(Exception):
    def __init__(self, message, validator=None, validator_value=None, instance=None, path=(), schema_path=()):
        super().__init__(message)
        self.message = message; self.validator = validator; self.validator_value = validator_value; self.instance = instance
        self.relative_path = deque(path); self.relative_schema_path = deque(schema_path)
    @property
    def absolute_path(self): return self.relative_path
    @property
    def absolute_schema_path(self): return self.relative_schema_path
