// Run INSIDE the existing NginxProxyManager container as app, after backing up its database.
// node configure-npm.mjs prepare|enable hostname upstream-host upstream-port
// prepare creates a disabled host; enable requests HTTPS and makes it reachable.
import database from '/opt/nginx-proxy-manager/db.js';
import User from '/opt/nginx-proxy-manager/models/user.js';
import ProxyHost from '/opt/nginx-proxy-manager/models/proxy_host.js';
import Certificate from '/opt/nginx-proxy-manager/models/certificate.js';
import TokenModel from '/opt/nginx-proxy-manager/models/token.js';
import Access from '/opt/nginx-proxy-manager/lib/access.js';
import internalCertificate from '/opt/nginx-proxy-manager/internal/certificate.js';
import internalProxyHost from '/opt/nginx-proxy-manager/internal/proxy-host.js';

const [action, hostname, upstream, portText] = process.argv.slice(2);
const port = Number(portText);
if (!['prepare', 'enable'].includes(action) || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(hostname || '') || !/^[a-zA-Z0-9.-]+$/.test(upstream || '') || !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid proxy setup arguments');
try {
  const owner = (await User.query().where('is_deleted', 0).where('is_disabled', 0)).find(user => user.roles.includes('admin'));
  if (!owner) throw new Error('No enabled proxy administrator');
  const signed = await TokenModel().create({ iss: 'local-maintenance', attrs: { id: owner.id }, scope: ['user'], expiresIn: '10m' });
  const access = new Access(signed.token);
  const matches = (await ProxyHost.query().where('is_deleted', 0)).filter(host => host.domain_names.includes(hostname));
  if (matches.length > 1) throw new Error('Duplicate proxy hosts; inspect before changing');
  let host = matches[0];
  if (host && (host.forward_host !== upstream || Number(host.forward_port) !== port || host.domain_names.length !== 1)) throw new Error('Existing proxy has different routing; inspect before changing');
  if (!host) {
    if (action !== 'prepare') throw new Error('Prepare the proxy host first');
    host = await internalProxyHost.create(access, {
      domain_names: [hostname], forward_scheme: 'http', forward_host: upstream, forward_port: port,
      access_list_id: 0, certificate_id: 0, ssl_forced: false, caching_enabled: false,
      block_exploits: true, allow_websocket_upgrade: true, http2_support: true,
      hsts_enabled: false, hsts_subdomains: false, enabled: false,
      advanced_config: 'client_max_body_size 16m;\nproxy_read_timeout 120s;\nproxy_send_timeout 120s;\nproxy_request_buffering off;\nproxy_buffering off;',
      locations: [], meta: {},
    });
  }
  if (action === 'enable') {
    let cert = (await Certificate.query().where('is_deleted', 0)).find(cert => cert.provider === 'letsencrypt' && cert.domain_names.includes(hostname));
    if (!cert) cert = await internalCertificate.create(access, { provider: 'letsencrypt', domain_names: [hostname], meta: {} });
    await internalProxyHost.update(access, { id: host.id, certificate_id: cert.id, ssl_forced: true, http2_support: true, caching_enabled: false, hsts_enabled: false, hsts_subdomains: false });
    host = await ProxyHost.query().findById(host.id);
    if (!host.enabled) await internalProxyHost.enable(access, { id: host.id });
  }
  host = await ProxyHost.query().findById(host.id);
  console.log(JSON.stringify({ id: host.id, domains: host.domain_names, upstream: host.forward_host, port: host.forward_port, enabled: host.enabled, sslForced: host.ssl_forced, certificateId: host.certificate_id }));
} finally { await database().destroy(); }
