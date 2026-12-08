'use strict';

const {isIP} = require('node:net');
const {networkInterfaces} = require('node:os');
const {fault} = require('../../integration/schema.cjs');

function overlayAddress(value) {
  if (typeof value !== 'string' || isIP(value) !== 4) return false;
  const [first, second] = value.split('.').map(Number);
  return first === 100 && second >= 64 && second <= 127;
}

function configureNetbird(host, configured, interfaces) {
  if (configured === undefined) return null;
  if (!overlayAddress(host)) throw new Error('NetBird 模式须将 HJZ_HOST 设置为本机 NetBird 的 IPv4 地址。');
  if (typeof configured !== 'string') throw new Error('HJZ_NETBIRD_PEERS 须为逗号分隔的设备 IPv4 地址。');
  const peerAddresses = configured.split(',').map(value => value.trim());
  if (!peerAddresses.every(overlayAddress)) {
    throw new Error('HJZ_NETBIRD_PEERS 中每项须为单个 NetBird IPv4 地址，不接受网段或空值。');
  }
  const assigned = Object.entries(interfaces || networkInterfaces()).some(([name, addresses]) =>
    /^(wt0|NetBird)$/i.test(name) && addresses.some(address =>
      (address.family === 'IPv4' || address.family === 4) && !address.internal && address.address === host)
  );
  if (!assigned) throw new Error('本机 wt0 或 NetBird 网卡上未找到指定 IP，请确认 NetBird 已连接。');
  return {host, peers: new Set(peerAddresses)};
}

function normalizeAddress(value) {
  return (value || '').replace(/^::ffff:/, '');
}

function enforceNetbird(req, {host, peers}) {
  const local = normalizeAddress(req.socket.localAddress);
  const source = normalizeAddress(req.socket.remoteAddress);
  if (local !== host || (source !== host && !peers.has(source))) {
    throw fault('这个入口仅供已批准的 NetBird 设备使用。', 403);
  }
  if (Object.keys(req.headers).some(name => name === 'forwarded' || name === 'x-real-ip' || name.startsWith('x-forwarded-'))) {
    throw fault('NetBird 入口仅支持设备直接连接。', 403);
  }
}

module.exports = {configureNetbird, enforceNetbird};

