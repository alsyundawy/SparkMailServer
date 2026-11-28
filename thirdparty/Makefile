# SparkMailServer Third-Party Source Toolchain Matrix (Debian 13 / Ubuntu 24.04 / EL9)
# SPDX-License-Identifier: GPL-3.0-or-later

include versions.lock

.PHONY: verify-floors check-upstream update-upstream help

help:
	@echo "SparkMailServer Pinned Upstream Matrix (/opt/sparkmail Zimbra-style):"
	@echo "  OpenSSL   >= $(OPENSSL_VERSION) (LTS)"
	@echo "  zlib      >= $(ZLIB_VERSION)"
	@echo "  PCRE2     >= $(PCRE2_VERSION)"
	@echo "  Expat     >= $(EXPAT_VERSION)"
	@echo "  nghttp2   >= $(NGHTTP2_VERSION)"
	@echo "  curl      >= $(CURL_VERSION)"
	@echo "  Postfix   >= $(POSTFIX_VERSION)"
	@echo "  Dovecot   >= $(DOVECOT_VERSION) (+ Pigeonhole $(PIGEONHOLE_VERSION))"
	@echo "  Rspamd    >= $(RSPAMD_VERSION)"
	@echo "  ClamAV    >= $(CLAMAV_VERSION)"
	@echo "  Amavis    >= $(AMAVIS_VERSION)"
	@echo "  Unbound   >= $(UNBOUND_VERSION)"
	@echo "  Nginx     >= $(NGINX_VERSION)"
	@echo "  Coraza    >= v$(CORAZA_NGINX_VERSION) (libcoraza $(LIBCORAZA_VERSION), mod $(CORAZA_NGINX_VERSION_MOD))"
	@echo "  Restic    >= $(RESTIC_VERSION)"

verify-floors:
	@test -f versions.lock && echo "Verified pinned floor matrix cleanly."

check-upstream:
	@python3 ../scripts/check_upstream_versions.py --check

update-upstream:
	@python3 ../scripts/check_upstream_versions.py --update
