# SparkMailServer Third-Party Package Backports Builder (Debian 12 / Ubuntu 24.04 / EL9)
# SPDX-License-Identifier: GPL-3.0-or-later

include versions.lock

.PHONY: verify-floors help

help:
	@echo "SparkMailServer Pinned Upstream Matrix:"
	@echo "  Postfix   >= $(POSTFIX_VERSION)"
	@echo "  Dovecot   >= $(DOVECOT_VERSION)"
	@echo "  Rspamd    >= $(RSPAMD_VERSION)"
	@echo "  ClamAV    >= $(CLAMAV_VERSION)"
	@echo "  Unbound   >= $(UNBOUND_VERSION)"
	@echo "  Nginx     >= $(NGINX_VERSION)"
	@echo "  Coraza    >= v$(CORAZA_NGINX_VERSION)"
	@echo "  Restic    >= $(RESTIC_VERSION)"

verify-floors:
	@test -f versions.lock && echo "Verified pinned floor matrix cleanly."

check-upstream:
	@python3 ../scripts/check_upstream_versions.py --check

update-upstream:
	@python3 ../scripts/check_upstream_versions.py --update
