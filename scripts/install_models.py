"""Installs Argos Translate model pairs (en<->CODE) for the given language codes.

Usage: .venv/bin/python scripts/install_models.py zh fr ja ...
Codes use Argos notation ('zh', 'nb'). Models land in ~/.local/share/argos-translate.
"""

import sys

import argostranslate.package


def main(codes: list[str]) -> None:
    argostranslate.package.update_package_index()
    available = argostranslate.package.get_available_packages()
    installed = {(p.from_code, p.to_code) for p in argostranslate.package.get_installed_packages()}
    wanted = {("en", c) for c in codes} | {(c, "en") for c in codes}
    for package in available:
        pair = (package.from_code, package.to_code)
        if pair in wanted and pair not in installed:
            print(f"installing {package.from_code} -> {package.to_code} ...", flush=True)
            package.install()
    have = {(p.from_code, p.to_code) for p in argostranslate.package.get_installed_packages()}
    missing = wanted - have
    for pair in sorted(missing):
        print(f"unavailable in the argos index: {pair[0]} -> {pair[1]}")
    print(f"installed pairs: {len(have)}")


if __name__ == "__main__":
    main(sys.argv[1:])
