"""Validate the immutable supplied package, schemas, references and exact bytes.

Requires jsonschema (Draft 2020-12). No dependency or file is silently installed.
Run from any directory: python tools/check-ironhaven.py
"""
import hashlib
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "content" / "ironhaven"


def main():
    try:
        from jsonschema import Draft202012Validator
    except ImportError as error:
        raise SystemExit("Install jsonschema in the validation environment; Draft202012Validator is required.") from error
    checksums = json.loads((PACKAGE / "package_checksums.json").read_text(encoding="utf-8"))["sha256"]
    actual = {path.relative_to(PACKAGE).as_posix() for path in PACKAGE.rglob("*") if path.is_file()}
    assert actual == set(checksums) | {"package_checksums.json"}, "Package inventory differs from original archive."
    for name, expected in checksums.items():
        path = (PACKAGE / name).resolve()
        assert path.is_relative_to(PACKAGE.resolve()) and not path.is_symlink(), f"Unsafe package path: {name}"
        assert hashlib.sha256(path.read_bytes()).hexdigest() == expected, f"Changed original package file: {name}"
    subprocess.run([sys.executable, str(PACKAGE / "tests" / "validate.py")], check=True, cwd=PACKAGE)
    schemas = sorted((PACKAGE / "schemas").glob("*.schema.json"))
    assert len(schemas) == 10, "Expected ten normalized database schemas."
    for path in schemas:
        schema = json.loads(path.read_text(encoding="utf-8"))
        Draft202012Validator.check_schema(schema)
        data_path = PACKAGE / "data" / path.name.replace(".schema.json", ".json")
        data = json.loads(data_path.read_text(encoding="utf-8"))
        Draft202012Validator(schema).validate(data)
        print(f"PASS Draft202012Validator: {data_path.name}")
    print(f"PASS Ironhaven: {len(checksums)} unchanged package files, {len(schemas)} schemas and supplied semantic validator.")


if __name__ == "__main__":
    main()
