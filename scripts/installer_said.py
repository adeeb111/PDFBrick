"""Says on a release what its Windows installer really is: the checksum of the very file that is there, and whether it is
signed. Signing is done by hand, after the build, so both can differ from what the build said (windows.yml, which asks
Windows about the signature):

    python scripts/installer_said.py v1.4.0 PDFBrick-Setup.exe Valid "The signer's name"
"""
import hashlib
import os
import re
import subprocess
import sys
import tempfile

NAME = "PDFBrick-Setup.exe"


def line(status: str, signer: str) -> str:
    if status == "Valid" and signer.strip():
        return "Windows signature: " + re.sub(r"[^\w .,()&-]", "", signer).strip()
    if status == "NotSigned":
        return "Windows signature: none. Windows will say that it does not know the publisher."
    return "Windows signature: there is one, but Windows could not confirm it."


def notes(body: str, sha: str, status: str, signer: str) -> str:
    """The notes with the installer's lines at the end, once, in place of what an earlier run said."""
    kept = [
        l
        for l in body.replace("\r\n", "\n").split("\n")
        if not re.match(r"SHA-256 of PDFBrick-Setup\.exe:|Windows signature: ", l)
    ]
    how = f"SHA-256 of {NAME}: `{sha}` (check it in PowerShell with `Get-FileHash {NAME}`)"
    return re.sub(r"\n{3,}", "\n\n", "\n".join(kept)).rstrip() + f"\n\n{how}\n\n{line(status, signer)}\n"


def main(tag: str, file: str, status: str, signer: str) -> None:
    with open(file, "rb") as f:
        sha = hashlib.sha256(f.read()).hexdigest()
    gh = lambda *a: subprocess.run(["gh", "release", *a], check=True, stdout=subprocess.PIPE).stdout
    with tempfile.TemporaryDirectory() as d:
        sums, said = os.path.join(d, f"{NAME}.sha256"), os.path.join(d, "notes.md")
        with open(sums, "w", encoding="ascii", newline="") as f:
            f.write(f"{sha}  {NAME}")
        gh("upload", tag, sums, "--clobber")
        body = gh("view", tag, "--json", "body", "--jq", ".body").decode("utf-8")
        with open(said, "w", encoding="utf-8", newline="") as f:
            f.write(notes(body, sha, status, signer))
        gh("edit", tag, "--notes-file", said)
    if status != "Valid":
        print(f"::warning::{NAME} on {tag}: {line(status, signer)} Once a signed one is on the release, run this job again.")
    print(f"{NAME} on {tag}: {sha}, signature: {status} {signer}")


if __name__ == "__main__":
    main(*(sys.argv[1:5] + [""] * 4)[:4])
