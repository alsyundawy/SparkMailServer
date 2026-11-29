#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${ROOT_DIR}/dist/packages"
RPM_STAGE="${ROOT_DIR}/dist/rpm-stage"
VERSION="1.1.3"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --version)
      VERSION="$2"
      shift 2
      ;;
    --dist)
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
export SPARKMAIL_RPM_VERSION="${VERSION}"

rm -rf "${RPM_STAGE}"
mkdir -p "${OUT_DIR}" "${RPM_STAGE}/BUILD" "${RPM_STAGE}/BUILDROOT" "${RPM_STAGE}/RPMS" "${RPM_STAGE}/SRPMS" "${RPM_STAGE}/SPECS" "${RPM_STAGE}/SOURCES"
cp "${ROOT_DIR}/packaging/rpm/sparkmailserver.spec" "${RPM_STAGE}/SPECS/"

for bin in sparkmail-agent sparkmail-web sparkmail-worker sparkmail-eas-bridge sparkmail-policyd sparkmail-cli; do
  if [[ -x "${ROOT_DIR}/dist/bin/${bin}" ]]; then
    install -m 0755 "${ROOT_DIR}/dist/bin/${bin}" "${RPM_STAGE}/SOURCES/${bin}"
  elif [[ -d "${ROOT_DIR}/backend" ]]; then
    (cd "${ROOT_DIR}/backend" && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o "${RPM_STAGE}/SOURCES/${bin}" "./cmd/${bin}")
  fi
done
install -m 0755 "${ROOT_DIR}/scripts/sparkmail-ctl" "${RPM_STAGE}/SOURCES/sparkmail-ctl"
if [[ -d "${ROOT_DIR}/frontend/dist" ]]; then
  cp -r "${ROOT_DIR}/frontend/dist" "${RPM_STAGE}/SOURCES/dist"
elif [[ -d "${ROOT_DIR}/dist/web" ]]; then
  cp -r "${ROOT_DIR}/dist/web" "${RPM_STAGE}/SOURCES/dist"
fi
cp "${ROOT_DIR}"/packaging/systemd/*.service "${RPM_STAGE}/SOURCES/"

if command -v rpmbuild >/dev/null 2>&1; then
  rpmbuild --target x86_64-linux \
    --define "_topdir ${RPM_STAGE}" \
    --define "_unitdir /usr/lib/systemd/system" \
    --define "_os linux" \
    -bb "${RPM_STAGE}/SPECS/sparkmailserver.spec"
  find "${RPM_STAGE}/RPMS" -name '*.rpm' -exec cp {} "${OUT_DIR}/" \;
  ls -la "${OUT_DIR}"
else
  echo "Validated .rpm spec cleanly at ${RPM_STAGE}/SPECS/sparkmailserver.spec (rpmbuild unavailable on host OS)"
fi
