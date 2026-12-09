import os from 'os';
import dgram from 'dgram';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { DeviceTelemetry } from '../../shared/types/user';

let cachedPublicIp = 'Определяется...';
let cachedHw = {
  hwidUuid: '',
  productId: 'Не определён',
  osEdition: `${os.type()} ${os.release()}`,
  osDisplayVersion: '',
  osBuild: os.release(),
  osInstallDate: 'Н/Д',
  motherboard: 'Определяется...',
  biosSerial: 'Определяется...',
  gpuModel: 'Определяется...',
  disksInfo: 'Определяется...',
  physicalRamGb: 0,
};

export function refreshHardwareAndIp(): void {
  const client = dgram.createSocket('udp4');
  const packet = Buffer.alloc(20);
  packet.writeUInt16BE(0x0001, 0);
  packet.writeUInt16BE(0x0000, 2);
  packet.writeUInt32BE(0x2112a442, 4);
  crypto.randomBytes(12).copy(packet, 8);

  client.on('message', (msg) => {
    if (msg.length >= 32 && msg.readUInt16BE(0) === 0x0101) {
      const xorIp = msg.readUInt32BE(28) ^ 0x2112a442;
      cachedPublicIp = [(xorIp >>> 24) & 0xff, (xorIp >>> 16) & 0xff, (xorIp >>> 8) & 0xff, xorIp & 0xff].join('.');
    }
    client.close();
  });
  client.on('error', () => {
    if (cachedPublicIp === 'Определяется...') cachedPublicIp = 'Локальный контур (Offline)';
    client.close();
  });
  client.send(packet, 0, packet.length, 3478, 'stun.cloudflare.com');
  setTimeout(() => {
    if (cachedPublicIp === 'Определяется...') cachedPublicIp = 'Локальный контур (NAT)';
    try { client.close(); } catch {}
  }, 3000);

  if (process.platform === 'win32') {
    const rawPs = [
      '$OutputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      '$cs = Get-CimInstance Win32_ComputerSystem',
      '$csp = Get-CimInstance Win32_ComputerSystemProduct',
      '$bios = Get-CimInstance Win32_BIOS',
      '$os = Get-CimInstance Win32_OperatingSystem',
      '$reg = Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion"',
      '$gpu = (Get-CimInstance Win32_VideoController | Select-Object -First 1).Name',
      '$disks = (Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object { "$($_.DeviceID) $([math]::Round($_.FreeSpace/1GB)) / $([math]::Round($_.Size/1GB)) GB" }) -join ", "',
      '$inst = if ($os.InstallDate) { $os.InstallDate.ToString("dd.MM.yyyy") } else { "Н/Д" }',
      '$build = "$($os.BuildNumber).$($reg.UBR)"',
      '$ram = [math]::Round(((Get-CimInstance Win32_PhysicalMemory | Measure-Object -Property Capacity -Sum).Sum)/1GB, 1)',
      'Write-Output "$($csp.UUID)|$($reg.ProductId)|$($os.Caption)|$($reg.DisplayVersion)|$build|$inst|$($cs.Manufacturer) $($cs.Model)|$($bios.SerialNumber)|$gpu|$disks|$ram"',
    ].join('; ');

    const encodedCmd = Buffer.from(rawPs, 'utf16le').toString('base64');

    execFile('powershell.exe', ['-NoProfile', '-EncodedCommand', encodedCmd], { encoding: 'utf8', timeout: 6000 }, (_err, stdout) => {
      const parts = stdout.trim().split('|');
      if (parts.length >= 11) {
        cachedHw = {
          hwidUuid: parts.at(0)?.trim() || '',
          productId: parts.at(1)?.trim() || 'Н/Д',
          osEdition: parts.at(2)?.trim() || `${os.type()} ${os.release()}`,
          osDisplayVersion: parts.at(3)?.trim() || '',
          osBuild: parts.at(4)?.trim() || os.release(),
          osInstallDate: parts.at(5)?.trim() || 'Н/Д',
          motherboard: parts.at(6)?.trim() || 'Стандартная платформа',
          biosSerial: parts.at(7)?.trim() || 'Н/Д',
          gpuModel: parts.at(8)?.trim() || 'Встроенная графика',
          disksInfo: parts.at(9)?.trim() || 'Н/Д',
          physicalRamGb: Number(parts.at(10)?.trim().replace(',', '.')) || 0,
        };
      }
    });
  }
}

function getNetworkDetails(): { localIp: string; macAddress: string; adapters: string[] } {
  const interfaces = os.networkInterfaces();
  let bestIp = '127.0.0.1';
  let bestMac = 'Не определён';
  let bestScore = -1;
  const adapters: string[] = [];

  const virtualKeywords = ['vethernet', 'wsl', 'hyper-v', 'virtual', 'vmware', 'vbox', 'docker', 'loopback', 'teredo', 'isatap'];

  for (const [name, list] of Object.entries(interfaces)) {
    if (!list) continue;
    const lowerName = name.toLowerCase();
    const isVirtual = virtualKeywords.some((kw) => lowerName.includes(kw));

    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal) {
        adapters.push(`${name}: ${iface.address}`);
        const hasRealMac = Boolean(iface.mac && iface.mac !== '00:00:00:00:00:00');
        const isLanRange = iface.address.startsWith('192.168.') || iface.address.startsWith('10.');

        let score = 0;
        if (!isVirtual) score += 10;
        if (hasRealMac) score += 5;
        if (isLanRange) score += 3;

        if (score > bestScore) {
          bestScore = score;
          bestIp = iface.address;
          bestMac = hasRealMac ? iface.mac.toUpperCase() : 'Не определён';
        }
      }
    }
  }
  return { localIp: bestIp, macAddress: bestMac, adapters };
}

export function collectLocalDeviceTelemetry(): DeviceTelemetry {
  const cpus = os.cpus();
  const firstCpu = cpus.at(0);
  const hostname = os.hostname();
  const osUser = os.userInfo().username;
  const arch = os.arch();
  const cpuModel = firstCpu?.model.trim() ?? 'Unknown CPU';
  const netInfo = getNetworkDetails();

  const stableSeed = cachedHw.hwidUuid && cachedHw.hwidUuid !== 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF'
    ? cachedHw.hwidUuid
    : `${hostname}|${arch}|${cpuModel}|${cpus.length}`;
  const deviceId = crypto.createHash('sha256').update(stableSeed, 'utf-8').digest('hex').slice(0, 24);

  return {
    deviceId,
    hwidUuid: cachedHw.hwidUuid || deviceId.toUpperCase(),
    productId: cachedHw.productId,
    hostname,
    osUser,
    osEdition: cachedHw.osEdition,
    osDisplayVersion: cachedHw.osDisplayVersion,
    osBuild: cachedHw.osBuild,
    osInstallDate: cachedHw.osInstallDate,
    arch,
    motherboard: cachedHw.motherboard,
    biosSerial: cachedHw.biosSerial,
    gpuModel: cachedHw.gpuModel,
    disksInfo: cachedHw.disksInfo,
    cpuModel,
    cpuCores: cpus.length,
    cpuSpeedMhz: firstCpu?.speed ?? 0,
    totalRamGb: cachedHw.physicalRamGb > 0 ? cachedHw.physicalRamGb : Math.ceil(os.totalmem() / (1024 ** 3)),
    freeRamGb: Number((os.totalmem() / (1024 ** 3)).toFixed(1)),
    uptimeHours: Number((os.uptime() / 3600).toFixed(1)),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    macAddress: netInfo.macAddress,
    networkAdapters: netInfo.adapters,
    localIp: netInfo.localIp,
    publicIp: cachedPublicIp,
    lastLoginAt: Date.now(),
  };
}
