#!/bin/sh
set -eu

# agy-omp installer for Linux (Ubuntu, Debian, Fedora, ...)
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/LinhDangDev/agy-acp-tern/main/install.sh | sh
#   curl -fsSL https://raw.githubusercontent.com/LinhDangDev/agy-acp-tern/main/install.sh | sh -s -- --version 1.0.0
#
# Options:
#   --version <version>  Install a specific release (1.0.0 or v1.0.0) instead of latest
#   --bin-dir <dir>      Install into this directory (default: ~/.local/bin)
#   -h, --help           Show this help
#
# Environment:
#   AGY_OMP_VERSION      Same as --version
#   AGY_OMP_BIN_DIR      Same as --bin-dir
#   AGY_OMP_REPO         GitHub repository (default: LinhDangDev/agy-acp-tern)
#   AGY_OMP_TARGET       Force a release target, e.g. linux-x64 / linux-arm64

REPO="${AGY_OMP_REPO:-LinhDangDev/agy-acp-tern}"
VERSION="${AGY_OMP_VERSION:-latest}"
BIN_DIR="${AGY_OMP_BIN_DIR:-}"

usage() {
    cat <<'EOF'
Usage: install.sh [--version <version>] [--bin-dir <dir>]

Installs the standalone `agy-omp` binary and an `agy-acp-omp` launcher wrapper
that runs the same binary in transparent ACP proxy mode.

Options:
  --version <version>  Install a specific release (1.0.0 or v1.0.0) instead of latest
  --bin-dir <dir>      Install into this directory (default: ~/.local/bin)
  -h, --help           Show this help
EOF
}

while [ $# -gt 0 ]; do
    case "$1" in
        --version)
            [ $# -ge 2 ] || { echo "Missing value for --version" >&2; exit 1; }
            VERSION="$2"
            shift 2
            ;;
        --version=*)
            VERSION="${1#*=}"
            shift
            ;;
        --bin-dir)
            [ $# -ge 2 ] || { echo "Missing value for --bin-dir" >&2; exit 1; }
            BIN_DIR="$2"
            shift 2
            ;;
        --bin-dir=*)
            BIN_DIR="${1#*=}"
            shift
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            echo "Unknown option: $1" >&2
            usage >&2
            exit 1
            ;;
    esac
done

fail() {
    echo "error: $1" >&2
    exit 1
}

if [ -z "$BIN_DIR" ]; then
    BIN_DIR="$HOME/.local/bin"
fi

# Resolve release download base URL.
if [ "$VERSION" = "latest" ] || [ -z "$VERSION" ]; then
    BASE_URL="https://github.com/${REPO}/releases/latest/download"
    RELEASE_LABEL="latest"
else
    case "$VERSION" in
        v*) NORMALIZED_VERSION="${VERSION#v}" ;;
        *) NORMALIZED_VERSION="$VERSION" ;;
    esac
    case "$NORMALIZED_VERSION" in
        [0-9]*) ;;
        *) fail "invalid version: $VERSION" ;;
    esac
    BASE_URL="https://github.com/${REPO}/releases/download/v${NORMALIZED_VERSION}"
    RELEASE_LABEL="v${NORMALIZED_VERSION}"
fi

# Detect OS/architecture unless AGY_OMP_TARGET forces one.
if [ -n "${AGY_OMP_TARGET:-}" ]; then
    ASSET="agy-omp-${AGY_OMP_TARGET}"
else
    case "$(uname -s)" in
        Linux) OS_NAME="linux" ;;
        Darwin)
            fail "prebuilt macOS binaries are not published; build from source: git clone https://github.com/LinhDangDev/agy-acp-tern.git agy-omp && cd agy-omp && bun link"
            ;;
        MINGW*|MSYS*|CYGWIN*)
            fail "this installer is for Linux; on Windows run install.ps1"
            ;;
        *)
            fail "unsupported operating system: $(uname -s)"
            ;;
    esac
    case "$(uname -m)" in
        x86_64|amd64|AMD64) ARCH_NAME="x64" ;;
        arm64|aarch64|ARM64) ARCH_NAME="arm64" ;;
        *)
            fail "unsupported architecture: $(uname -m)"
            ;;
    esac
    ASSET="agy-omp-${OS_NAME}-${ARCH_NAME}"
fi

command -v curl >/dev/null 2>&1 || fail "curl is required"

TMP_DIR="$(mktemp -d 2>/dev/null || mktemp -d -t agy-omp-install)"
cleanup() {
    rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

BINARY_PATH="$TMP_DIR/$ASSET"
SUMS_PATH="$TMP_DIR/SHA256SUMS"

echo "Downloading ${ASSET} (${RELEASE_LABEL})..."
curl -fsSL "${BASE_URL}/${ASSET}" -o "$BINARY_PATH" || fail "failed to download ${BASE_URL}/${ASSET}"
curl -fsSL "${BASE_URL}/SHA256SUMS" -o "$SUMS_PATH" || fail "failed to download ${BASE_URL}/SHA256SUMS"

EXPECTED="$(awk -v f="$ASSET" '$2 == f || $2 == "*" f { print $1; exit }' "$SUMS_PATH")"
[ -n "$EXPECTED" ] || fail "SHA256SUMS has no entry for ${ASSET}"

if command -v sha256sum >/dev/null 2>&1; then
    ACTUAL="$(sha256sum "$BINARY_PATH" | awk '{ print $1 }')"
elif command -v shasum >/dev/null 2>&1; then
    ACTUAL="$(shasum -a 256 "$BINARY_PATH" | awk '{ print $1 }')"
else
    fail "sha256sum or shasum is required to verify the download"
fi

[ "$ACTUAL" = "$EXPECTED" ] || fail "checksum mismatch for ${ASSET} (expected ${EXPECTED}, got ${ACTUAL})"
echo "Checksum verified."

mkdir -p "$BIN_DIR"
INSTALLED="$BIN_DIR/agy-omp"

# Write beside the target first, then move into place (safe when replacing).
cp "$BINARY_PATH" "$INSTALLED.tmp"
chmod 0755 "$INSTALLED.tmp"
mv -f "$INSTALLED.tmp" "$INSTALLED"

# Wrapper for transparent ACP proxy mode. AGY_OMP_MODE=proxy tells the unified
# binary to run the proxy even if agy-omp is invoked via a symlink.
PROXY_LAUNCHER="$BIN_DIR/agy-acp-omp"
cat > "$PROXY_LAUNCHER" <<'EOF'
#!/bin/sh
SELF_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
AGY_OMP_MODE=proxy exec "$SELF_DIR/agy-omp" "$@"
EOF
chmod 0755 "$PROXY_LAUNCHER"

echo "Installed agy-omp to $INSTALLED"
"$INSTALLED" --version

case ":${PATH:-}:" in
    *":${BIN_DIR}:"*) ;;
    *)
        echo ""
        echo "Note: $BIN_DIR is not on your PATH yet. Add it with:"
        echo "  export PATH=\"$BIN_DIR:\$PATH\""
        echo "(add that line to ~/.profile, ~/.bashrc, or ~/.zshrc to keep it)"
        ;;
esac
