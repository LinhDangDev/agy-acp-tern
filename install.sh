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
#   NO_COLOR             Disable colors and the decorated installer UI
#   AGY_OMP_PLAIN        Disable colors and the decorated installer UI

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
    if [ "$UI" = "1" ]; then
        printf '\n%s  x %s%s\n' "$RED$BOLD" "$1" "$RESET" >&2
    else
        echo "error: $1" >&2
    fi
    exit 1
}

if [ -z "$BIN_DIR" ]; then
    BIN_DIR="$HOME/.local/bin"
fi

# Decorative installer UI: enabled only on an interactive color terminal
# (or when AGY_OMP_FORCE_UI=1 is set explicitly for demos/tests).
UI=0
if [ -z "${NO_COLOR:-}" ] && [ -z "${AGY_OMP_PLAIN:-}" ]; then
    if [ "${AGY_OMP_FORCE_UI:-}" = "1" ]; then
        UI=1
    elif [ -t 1 ] && [ -t 2 ] && [ "${TERM:-dumb}" != "dumb" ]; then
        UI=1
    fi
fi

if [ "$UI" = "1" ]; then
    RESET="$(printf '\033[0m')"
    BOLD="$(printf '\033[1m')"
    DIM="$(printf '\033[2m')"
    CYAN="$(printf '\033[36m')"
    GREEN="$(printf '\033[32m')"
    YELLOW="$(printf '\033[33m')"
    RED="$(printf '\033[31m')"
    BOLD_CYAN="$(printf '\033[1;36m')"
    BOLD_GREEN="$(printf '\033[1;32m')"
else
    RESET=""; BOLD=""; DIM=""; CYAN=""; GREEN=""; YELLOW=""; RED=""; BOLD_CYAN=""; BOLD_GREEN=""
fi

show_banner() {
    [ "$UI" = "1" ] || return 0
    printf '\n%s  +--------------------------------------------------------+%s\n' "$CYAN" "$RESET"
    printf '    %s%sagy-omp installer%s\n' "$BOLD_CYAN" "$BOLD" "$RESET"
    printf '    %sOMP-style Antigravity UI + transparent ACP proxy%s\n' "$DIM" "$RESET"
    printf '%s  +--------------------------------------------------------+%s\n' "$CYAN" "$RESET"
    printf '  %srelease%s %s   %starget%s %s\n' "$DIM" "$RESET" "$RELEASE_LABEL" "$DIM" "$RESET" "$ASSET"
    printf '  %sbin dir%s %s\n' "$DIM" "$RESET" "$BIN_DIR"
}

step() {
    [ "$UI" = "1" ] || return 0
    printf '\n%s  [%s/4]%s %s%s%s\n' "$CYAN" "$1" "$RESET" "$BOLD" "$2" "$RESET"
}

ok() {
    if [ "$UI" = "1" ]; then
        printf '    %sOK%s  %s\n' "$GREEN" "$RESET" "$1"
    else
        echo "$1"
    fi
}

info() {
    if [ "$UI" = "1" ]; then
        printf '    %s%s%s\n' "$DIM" "$1" "$RESET"
    fi
}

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

show_banner

TMP_DIR="$(mktemp -d 2>/dev/null || mktemp -d -t agy-omp-install)"
cleanup() {
    rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

BINARY_PATH="$TMP_DIR/$ASSET"
SUMS_PATH="$TMP_DIR/SHA256SUMS"

step 1 "Resolving release"
info "${REPO} · ${ASSET}"
info "Install directory: ${BIN_DIR}"

step 2 "Downloading ${ASSET} (${RELEASE_LABEL})"
if [ "$UI" = "1" ]; then
    curl -fL --progress-bar "${BASE_URL}/${ASSET}" -o "$BINARY_PATH" || fail "failed to download ${BASE_URL}/${ASSET}"
    curl -fsSL "${BASE_URL}/SHA256SUMS" -o "$SUMS_PATH" || fail "failed to download ${BASE_URL}/SHA256SUMS"
else
    echo "Downloading ${ASSET} (${RELEASE_LABEL})..."
    curl -fsSL "${BASE_URL}/${ASSET}" -o "$BINARY_PATH" || fail "failed to download ${BASE_URL}/${ASSET}"
    curl -fsSL "${BASE_URL}/SHA256SUMS" -o "$SUMS_PATH" || fail "failed to download ${BASE_URL}/SHA256SUMS"
fi

step 3 "Verifying SHA-256 checksum"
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
if [ "$UI" = "1" ]; then
    ok "Checksum verified (${EXPECTED%"${EXPECTED#????????????}"}...)"
else
    echo "Checksum verified."
fi

step 4 "Installing binaries"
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

VERSION_OUT="$("$INSTALLED" --version 2>/dev/null || echo "agy-omp")"
if [ "$UI" = "1" ]; then
    ok "agy-omp      -> ${INSTALLED}"
    ok "agy-acp-omp  -> ${PROXY_LAUNCHER}"
    printf '\n  %s+-- Installed -----------------------------------------------+%s\n' "$GREEN" "$RESET"
    printf '  %s%s%s\n' "$BOLD_GREEN" "$VERSION_OUT" "$RESET"
    printf '  %s%-18s%s  %sagy-omp%s\n' "$DIM" "Standalone OMP UI" "$RESET" "$CYAN" "$RESET"
    printf '  %s%-18s%s  %sagy-acp-omp%s\n' "$DIM" "ACP proxy for Tern" "$RESET" "$CYAN" "$RESET"
    printf '  %s+----------------------------------------------------------+%s\n' "$GREEN" "$RESET"
else
    echo "Installed agy-omp to $INSTALLED"
    "$INSTALLED" --version
fi

case ":${PATH:-}:" in
    *":${BIN_DIR}:"*)
        if [ "$UI" = "1" ]; then
            printf '  %s%s is already on your PATH.%s\n\n' "$DIM" "$BIN_DIR" "$RESET"
        fi
        ;;
    *)
        if [ "$UI" = "1" ]; then
            printf '  %s!%s  %s is not on your PATH yet. Add it with:\n' "$YELLOW$BOLD" "$RESET" "$BIN_DIR"
            printf '     %sexport PATH="%s:$PATH"%s\n' "$CYAN" "$BIN_DIR" "$RESET"
            printf '     %s(add that line to ~/.profile, ~/.bashrc, or ~/.zshrc to keep it)%s\n\n' "$DIM" "$RESET"
        else
            echo ""
            echo "Note: $BIN_DIR is not on your PATH yet. Add it with:"
            echo "  export PATH=\"$BIN_DIR:\$PATH\""
            echo "(add that line to ~/.profile, ~/.bashrc, or ~/.zshrc to keep it)"
        fi
        ;;
esac
