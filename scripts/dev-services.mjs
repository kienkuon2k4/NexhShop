// Chạy identity, core, ordering, search, media, payment, notification, chat và gateway cùng lúc (chế độ watch), gộp log có tiền tố tên service.
// Dừng bằng Ctrl+C: tắt tất cả. Một service thoát thì các service khác vẫn chạy.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const services = [
  { name: 'identity', color: 35 },
  { name: 'core', color: 36 },
  { name: 'ordering', color: 32 },
  { name: 'search', color: 34 },
  { name: 'media', color: 31 },
  { name: 'payment', color: 92 },
  { name: 'notification', color: 95 },
  { name: 'chat', color: 96 },
  { name: 'gateway', color: 33 },
];

const children = services.map(({ name, color }) => {
  const child = spawn('npm', ['run', 'dev', '-w', `@nextshop/${name}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = `\x1b[${color}m${name.padEnd(8)}\x1b[0m |`;
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on('line', line => console.log(prefix, line));
  }
  child.on('exit', code => console.log(prefix, `đã thoát (mã ${code})`));
  return child;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const child of children) child.kill('SIGTERM');
    process.exit(0);
  });
}
