import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bin, install, Tunnel } from 'cloudflared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_SERVER = path.resolve(ROOT_DIR, 'dist/server/index.js');
const DIST_CLIENT_HTML = path.resolve(ROOT_DIR, 'dist/client/index.html');
const SHARE_FILE = path.resolve(ROOT_DIR, '.share-url.json');
const PORT = process.env.PORT && Number(process.env.PORT) > 0 ? String(Number(process.env.PORT)) : '3000';
const LOCAL_URL = `http://127.0.0.1:${PORT}`;

function removeShareFile() {
  try {
    fs.rmSync(SHARE_FILE, { force: true });
  } catch {
    // Ignore cleanup errors
  }
}

async function waitForServerReady(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${LOCAL_URL}/api/lan-info`);
      if (res.status === 200) {
        return await res.json();
      }
    } catch {
      // Server still starting up
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server không phản hồi tại ${LOCAL_URL}/api/lan-info sau ${timeoutMs / 1000}s`);
}

function startQuickTunnel(targetUrl, timeoutMs = 45000) {
  const tunnel = Tunnel.quick(targetUrl, { '--no-autoupdate': true });
  const urlPromise = new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Hết thời gian chờ Cloudflare Quick Tunnel cấp URL công khai.'));
      }
    }, timeoutMs);

    const handleCandidate = (text) => {
      if (settled) return;
      const match = String(text).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (match) {
        settled = true;
        clearTimeout(timer);
        resolve(match[0]);
      }
    };

    tunnel.on('url', handleCandidate);
    tunnel.on('stdout', handleCandidate);
    tunnel.on('stderr', handleCandidate);
    tunnel.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
    tunnel.on('exit', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`cloudflared thoát sớm (code=${code ?? 'null'}) trước khi tạo được tunnel.`));
      }
    });
  });

  return { tunnel, urlPromise };
}

async function main() {
  if (!fs.existsSync(DIST_SERVER) || !fs.existsSync(DIST_CLIENT_HTML)) {
    console.error('❌ Chưa có bản build production (`dist/server/index.js` hoặc `dist/client/index.html`).');
    console.error('👉 Vui lòng chạy `npm.cmd run build` trước khi mở link chơi chung!');
    process.exit(1);
  }

  removeShareFile();

  if (!fs.existsSync(bin)) {
    console.log('⬇️  Đang tải cloudflared lần đầu để tạo link chơi chung...');
    await install(bin);
    console.log('✅ Tải cloudflared hoàn tất!');
  }

  let serverProc = null;
  let tunnelObj = null;
  let shuttingDown = false;

  const cleanup = (exitCode = null) => {
    if (shuttingDown) return;
    shuttingDown = true;
    removeShareFile();
    if (tunnelObj) {
      try {
        tunnelObj.stop();
      } catch {
        // ignore
      }
      try {
        tunnelObj.process?.kill();
      } catch {
        // ignore
      }
    }
    if (serverProc && !serverProc.killed) {
      try {
        serverProc.kill();
      } catch {
        // ignore
      }
    }
    if (exitCode !== null) {
      process.exit(exitCode);
    }
  };

  process.on('SIGINT', () => {
    console.log('\n🛑 Đang dừng server và đóng Cloudflare Tunnel...');
    cleanup(0);
  });
  process.on('SIGTERM', () => cleanup(0));
  process.on('exit', () => removeShareFile());

  console.log(`🚀 Đang khởi động Fluffy Brawl server tại ${LOCAL_URL}...`);
  serverProc = spawn(process.execPath, [DIST_SERVER], {
    cwd: ROOT_DIR,
    env: { ...process.env, PORT },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  serverProc.stdout?.on('data', (chunk) => {
    process.stdout.write(chunk);
  });
  serverProc.stderr?.on('data', (chunk) => {
    process.stderr.write(chunk);
  });
  serverProc.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`❌ Server đã dừng bất ngờ (code=${code ?? 'null'}).`);
      cleanup(1);
    }
  });

  try {
    const lanInfo = await waitForServerReady();
    console.log('🌐 Đang mở Cloudflare Quick Tunnel (miễn phí, không cần tài khoản)...');

    const { tunnel, urlPromise } = startQuickTunnel(LOCAL_URL);
    tunnelObj = tunnel;

    tunnel.on('exit', (code) => {
      if (!shuttingDown) {
        console.error(`❌ Cloudflare Tunnel đã đóng bất ngờ (code=${code ?? 'null'}).`);
        cleanup(1);
      }
    });

    const publicUrl = await urlPromise;
    fs.writeFileSync(
      SHARE_FILE,
      JSON.stringify(
        {
          url: publicUrl,
          port: Number(PORT),
          startedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      'utf8',
    );

    const lanUrls = Array.isArray(lanInfo?.ips)
      ? lanInfo.ips.map((ip) => `http://${ip}:${PORT}`)
      : [];

    console.log('');
    console.log('==============================================================');
    console.log('🎉 FLUFFY BRAWL 3D — SẴN SÀNG CHƠI CHUNG VỚI ĐỒNG NGHIỆP! 🎉');
    console.log('==============================================================');
    console.log(`PUBLIC_URL=${publicUrl}`);
    console.log(`🔗 Gửi link này cho mọi người: ${publicUrl}`);
    if (lanUrls.length > 0) {
      console.log(`📡 Hoặc trong mạng LAN:       ${lanUrls.join(', ')}`);
    }
    console.log(`💻 Trên máy chủ này:         http://localhost:${PORT}`);
    console.log('🛑 Nhấn Ctrl+C để dừng server và đóng link chia sẻ.');
    console.log('==============================================================');
    console.log('');
  } catch (err) {
    cleanup();
    throw err;
  }
}

main().catch((err) => {
  console.error('❌ Không thể khởi chạy chia sẻ:', err?.message ?? err);
  removeShareFile();
  process.exit(1);
});
