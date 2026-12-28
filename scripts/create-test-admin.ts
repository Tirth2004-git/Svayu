/**
 * Sets up the temporary admin for testing on this computer, in .env. Only a hash of the password is saved.
 *
 *   npm run admin:test -- <email> <password>
 *   npm run admin:test -- --remove
 *
 * Restart the server afterwards. The database is not touched.
 */
import fs from 'fs';
import { testAdminHash } from '../server/services/testAdmin.ts';

const [email, password] = process.argv.slice(2);
const remove = email === '--remove';
if (process.env.NODE_ENV === 'production') {
  console.error('The test admin cannot be set up in production.');
  process.exit(1);
}
if (!remove && (!/^\S+@\S+\.\S+$/.test(email ?? '') || !password)) {
  console.error('Use: npm run admin:test -- <email> <password>');
  process.exit(1);
}

const current = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
const eol = current.includes('\r\n') ? '\r\n' : '\n';
// Every other line stays exactly as it was
let next = current.replace(/^(# Temporary test admin|TEST_ADMIN_(EMAIL|PASSWORD_HASH)=).*(\r?\n|$)/gm, '');
if (!remove) {
  if (next && !next.endsWith('\n')) next += eol;
  next += [
    '# Temporary test admin: works on this computer only, never in production. Remove before launch.',
    `TEST_ADMIN_EMAIL="${email}"`,
    `TEST_ADMIN_PASSWORD_HASH="${await testAdminHash(password)}"`,
    '',
  ].join(eol);
}
fs.writeFileSync('.env', next);
console.log(`Test admin ${remove ? 'removed' : 'saved'}. Restart the server.`);
