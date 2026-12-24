"""Review a committed release branch against its exact remote publication base."""
import argparse
import re
import subprocess


def validate(base, current, paths, bulletin):
    if base != current:
        raise ValueError("Publishing branch moved")
    if not re.fullmatch(r"tools/claims/release-\d{4}-\d{2}-\d{2}\.json", bulletin):
        raise ValueError("Invalid bulletin path")
    if set(paths) != {"claims.json", bulletin}:
        raise ValueError("Unexpected changed paths: " + repr(paths))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base")
    parser.add_argument("bulletin")
    args = parser.parse_args()
    remote = subprocess.check_output(["git", "ls-remote", "origin", "refs/heads/gh-pages"], text=True).split()[0]
    subprocess.run(["git", "merge-base", "--is-ancestor", args.base, "HEAD"], check=True)
    paths = subprocess.check_output(["git", "diff", "--no-renames", "--name-only", args.base, "HEAD"], text=True).splitlines()
    validate(args.base, remote, paths, args.bulletin)
    print("Verified claims-only tree against", remote)
