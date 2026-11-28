#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${ROOT_DIR}/dist/packages"
PKG_STAGE="${ROOT_DIR}/dist/deb-stage"

rm -rf "${PKG_STAGE}"
mkdir -p "${OUT_DIR}" "${PKG_STAGE}/DEBIAN" "${PKG_STAGE}/usr/local/bin" "${PKG_STAGE}/usr/share/sparkmail/frontend" "${PKG_STAGE}/etc/systemd/system"

cp "${ROOT_DIR}/packaging/deb/control" "${PKG_STAGE}/DEBIAN/control"
for bin in sparkmail-agent sparkmail-web sparkmail-worker sparkmail-eas-bridge sparkmail-cli; do
  (cd "${ROOT_DIR}/backend" && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o "${PKG_STAGE}/usr/local/bin/${bin}" "./cmd/${bin}")
done
install -m 0755 "${ROOT_DIR}/scripts/sparkmail-ctl" "${PKG_STAGE}/usr/local/bin/sparkmail-ctl"
cp -r "${ROOT_DIR}/frontend/dist" "${PKG_STAGE}/usr/share/sparkmail/frontend/dist"
cp "${ROOT_DIR}"/packaging/systemd/*.service "${PKG_STAGE}/etc/systemd/system/"

if command -v dpkg-deb >/dev/null 2>&1; then
  dpkg-deb --build --root-owner-group "${PKG_STAGE}" "${OUT_DIR}/sparkmailserver_1.0.0_amd64.deb"
else
  echo "Staged .deb root cleanly at ${PKG_STAGE} (dpkg-deb unavailable on host OS)"
fi
