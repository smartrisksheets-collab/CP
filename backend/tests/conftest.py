"""Test-wide settings: a throwaway signing key, so importing the app never needs a real one."""
import os

os.environ.setdefault("JWT_SECRET", "test-secret")
