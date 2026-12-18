#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${ROOT_DIR}/dist/packages"
PKG_STAGE="${ROOT_DIR}/dist/deb-stage"
VERSION="1.1.4"
ARCH="amd64"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --version)
      VERSION="$2"
      shift 2
      ;;
    --arch)
      ARCH="$2"
      shift 2
      ;;
    --output)
      OUT_DIR="$2"
      shift 2
      ;;
    *)
      shift
      ;;
  esac
done

rm -rf "${PKG_STAGE}"
mkdir -p "${OUT_DIR}" "${PKG_STAGE}/DEBIAN" "${PKG_STAGE}/usr/local/bin" "${PKG_STAGE}/usr/share/sparkmail/frontend" "${PKG_STAGE}/etc/systemd/system"

cp "${ROOT_DIR}/packaging/deb/control" "${PKG_STAGE}/DEBIAN/control"
for bin in sparkmail-agent sparkmail-web sparkmail-worker sparkmail-eas-bridge sparkmail-policyd sparkmail-cli; do
  if [[ -x "${ROOT_DIR}/dist/bin/${bin}" ]]; then
    install -m 0755 "${ROOT_DIR}/dist/bin/${bin}" "${PKG_STAGE}/usr/local/bin/${bin}"
  elif [[ -d "${ROOT_DIR}/backend" ]]; then
    (cd "${ROOT_DIR}/backend" && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o "${PKG_STAGE}/usr/local/bin/${bin}" "./cmd/${bin}")
  fi
done
install -m 0755 "${ROOT_DIR}/scripts/sparkmail-ctl" "${PKG_STAGE}/usr/local/bin/sparkmail-ctl"
if [[ -d "${ROOT_DIR}/frontend/dist" ]]; then
  cp -R "${ROOT_DIR}/frontend/dist" "${PKG_STAGE}/usr/share/sparkmail/frontend/dist"
elif [[ -d "${ROOT_DIR}/dist/web" ]]; then
  cp -R "${ROOT_DIR}/dist/web" "${PKG_STAGE}/usr/share/sparkmail/frontend/dist"
fi
cp "${ROOT_DIR}"/packaging/systemd/*.service "${PKG_STAGE}/etc/systemd/system/"

if command -v dpkg-deb >/dev/null 2>&1; then
  dpkg-deb --build --root-owner-group "${PKG_STAGE}" "${OUT_DIR}/sparkmailserver_${VERSION}_${ARCH}.deb"
else
  echo "Staged .deb root cleanly at ${PKG_STAGE} (dpkg-deb unavailable on host OS)"
fi
