import { readConfig } from '../src/config';
import { metadataUrl, privateAddress, redirectAllowed, validRedirectUri } from '../src/oauth/clients';

describe('privateAddress (SSRF guard for client metadata documents)', () => {
  it('refuses this machine, private networks, link-local, CGNAT and multicast', () => {
    for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.5.4', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:a00:1', '::10.0.0.1', '64:ff9b::a00:1', '2002:a00:1::1', 'not-an-ip']) {
      expect([ip, privateAddress(ip)]).toEqual([ip, true]);
    }
  });

  it('lets public addresses through', () => {
    for (const ip of ['93.184.216.34', '172.32.0.1', '100.128.0.1', '8.8.8.8', '2606:4700::1111', '::ffff:93.184.216.34']) {
      expect([ip, privateAddress(ip)]).toEqual([ip, false]);
    }
  });
});

describe('metadataUrl', () => {
  it('takes https URLs with a path on a public-looking host', () => {
    expect(metadataUrl('https://claude.ai/oauth/client.json')?.host).toBe('claude.ai');
  });

  it('refuses everything else', () => {
    for (const id of ['http://claude.ai/c.json', 'https://claude.ai/', 'https://claude.ai/c.json#x', 'https://u:p@claude.ai/c.json', 'https://localhost./c.json', 'https://a.internal/c.json', 'https://10.0.0.1/c.json', 'https://[::1]/c.json', 'nope']) {
      expect([id, metadataUrl(id)]).toEqual([id, null]);
    }
  });
});

describe('redirect addresses', () => {
  it('https anywhere, http only on loopback, never a fragment', () => {
    expect(validRedirectUri('https://claude.ai/api/mcp/auth_callback')).toBe(true);
    expect(validRedirectUri('http://127.0.0.1:5000/cb')).toBe(true);
    expect(validRedirectUri('http://evil.example/cb')).toBe(false);
    expect(validRedirectUri('https://claude.ai/cb#x')).toBe(false);
    expect(validRedirectUri('myapp://cb')).toBe(false);
  });

  it('exact match, but a loopback address may use any port (OAuth 2.1 §8.4.2)', () => {
    const reg = ['https://claude.ai/cb', 'http://127.0.0.1/callback'];
    expect(redirectAllowed(reg, 'https://claude.ai/cb')).toBe(true);
    expect(redirectAllowed(reg, 'https://claude.ai:8443/cb')).toBe(false);
    expect(redirectAllowed(reg, 'http://127.0.0.1:51234/callback')).toBe(true);
    expect(redirectAllowed(reg, 'http://127.0.0.1:51234/other')).toBe(false);
    expect(redirectAllowed(reg, 'http://localhost:51234/callback')).toBe(false);
  });
});

describe('config', () => {
  it('reads the public address of the API', () => {
    const base = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' };
    expect(readConfig({ ...base, TINEX_PUBLIC_URL: 'https://api.tinex.liyard.cloud' }).publicUrl).toBe('https://api.tinex.liyard.cloud');
    expect(readConfig(base).publicUrl).toBeUndefined();
  });
});
