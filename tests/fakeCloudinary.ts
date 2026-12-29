import http from 'node:http';
import type { AddressInfo } from 'node:net';

/** Local stand-in for Cloudinary, so no test ever sends a file out. */
export async function startFakeCloudinary() {
  const uploads: Array<{ url: string; body: string }> = [];
  const deleted: string[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('latin1');
      const field = (name: string) =>
        new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(body)?.[1] ?? new URLSearchParams(body).get(name) ?? '';
      res.setHeader('Content-Type', 'application/json');
      if (fake.failing) {
        res.statusCode = 500;
        return res.end(JSON.stringify({ error: { message: 'down' } }));
      }
      if (req.method === 'GET') {
        // The newest file, as it was sent
        const file = /name="file"[^]*?\r\n\r\n([^]*?)\r\n--/.exec(uploads.at(-1)?.body ?? '')?.[1] ?? '';
        res.setHeader('Content-Type', 'application/octet-stream');
        return res.end(Buffer.from(file, 'latin1'));
      }
      if (req.url!.endsWith('/destroy')) {
        deleted.push(field('public_id'));
        return res.end(JSON.stringify({ result: 'ok' }));
      }
      uploads.push({ url: req.url!, body });
      res.end(JSON.stringify({ public_id: field('public_id'), bytes: 100, format: 'png' }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const fake = {
    env: { CLOUDINARY_URL: `cloudinary://testkey:testsecret@testcloud?upload_prefix=${encodeURIComponent(address)}` },
    uploads,
    deleted,
    failing: false,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
  return fake;
}

export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(60, 1)]);
export const PDF = Buffer.from('%PDF-1.4 test file for uploads');
