import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';

const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = String(process.env.ADMIN_PASSWORD || '');
const name = String(process.env.ADMIN_NAME || 'Placement Cell').trim().slice(0, 80);

if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
  console.error('[admin:setup] Set a valid ADMIN_EMAIL in server/.env first.');
  process.exit(1);
}
if (password.length < 8 || password.length > 128) {
  console.error('[admin:setup] ADMIN_PASSWORD must be between 8 and 128 characters.');
  process.exit(1);
}
if (!process.env.MONGO_URI) {
  console.error('[admin:setup] MONGO_URI is missing from server/.env.');
  process.exit(1);
}

try {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  const existing = await User.findOne({ email }).select('+passwordHash');
  if (existing && existing.role !== 'admin') {
    throw new Error('That email is already registered as a student. Choose a separate admin email.');
  }

  const passwordHash = await User.hashPassword(password);
  if (existing) {
    existing.name = name || existing.name;
    existing.passwordHash = passwordHash;
    await existing.save();
    console.log(`[admin:setup] Updated admin login: ${email}`);
  } else {
    await User.create({ name: name || 'Placement Cell', email, passwordHash, role: 'admin' });
    console.log(`[admin:setup] Created admin login: ${email}`);
  }
  console.log('[admin:setup] Database records were preserved. Remove ADMIN_EMAIL and ADMIN_PASSWORD from server/.env now.');
} catch (error) {
  console.error(`[admin:setup] ${error.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => {});
}
