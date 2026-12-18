%global _build_id_links none
%global debug_package %{nil}

Name:           sparkmailserver
Version:        1.1.4
Release:        1
Summary:        Enterprise Unified Mail, Collaboration & Security Gateway Server
License:        GPL-3.0-or-later
URL:            https://github.com/alsyundawy/SparkMailServer

Requires:       shadow-utils, ca-certificates, sqlite

%description
SparkMailServer unifies Postfix, Dovecot, Rspamd, ClamAV, Unbound DNSCache, CrowdSec,
Restic, JMAP/CalDAV/CardDAV/WebDAV/EAS, and Shared Inbox collaboration under a
privilege-separated Go + React 19 control plane.

%install
mkdir -p %{buildroot}/usr/local/bin
mkdir -p %{buildroot}/usr/share/sparkmail/frontend
mkdir -p %{buildroot}%{_unitdir}
install -m 0755 %{_sourcedir}/sparkmail-agent %{_sourcedir}/sparkmail-web %{_sourcedir}/sparkmail-worker %{_sourcedir}/sparkmail-eas-bridge %{_sourcedir}/sparkmail-policyd %{_sourcedir}/sparkmail-cli %{_sourcedir}/sparkmail-ctl %{buildroot}/usr/local/bin/
cp -r %{_sourcedir}/dist %{buildroot}/usr/share/sparkmail/frontend/dist
install -m 0644 %{_sourcedir}/sparkmail-*.service %{buildroot}%{_unitdir}/

%files
/usr/local/bin/sparkmail-agent
/usr/local/bin/sparkmail-web
/usr/local/bin/sparkmail-worker
/usr/local/bin/sparkmail-eas-bridge
/usr/local/bin/sparkmail-policyd
/usr/local/bin/sparkmail-cli
/usr/local/bin/sparkmail-ctl
/usr/share/sparkmail/frontend/dist
%{_unitdir}/sparkmail-*.service
