require('dotenv').config();

const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const { isValidPassword } = require('../auth');

async function createAdmin() {
    const username = process.env.ADMIN_USERNAME?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    if (!username || !/^[a-z0-9._-]{3,80}$/i.test(username)) {
        throw new Error('Set ADMIN_USERNAME to a 3–80 character username.');
    }
    if (!isValidPassword(password, 12)) {
        throw new Error('Set ADMIN_PASSWORD to at least 12 characters and no more than 72 UTF-8 bytes.');
    }
    if (!Object.prototype.hasOwnProperty.call(process.env, 'DB_PASSWORD')) {
        throw new Error('Set DB_PASSWORD in server/.env first.');
    }

    const db = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME || 'electro_ecom',
        connectionLimit: 2,
    });

    try {
        const passwordHash = await bcrypt.hash(password, 12);
        const [result] = await db.execute(
            `INSERT INTO ecom_users (name, username, email, password_hash) VALUES (?, ?, NULL, ?)
             ON DUPLICATE KEY UPDATE name = VALUES(name), password_hash = VALUES(password_hash)`,
            [username, username, passwordHash],
        );
        const userId = result.insertId
            ? result.insertId
            : (await db.execute('SELECT id FROM ecom_users WHERE username = ? LIMIT 1', [username]))[0][0].id;
        await db.execute('INSERT IGNORE INTO ecom_admins (user_id) VALUES (?)', [userId]);
        console.log(`Administrator account ready for username ${username}.`);
    } finally {
        await db.end();
    }
}

if (require.main === module) {
    createAdmin().catch((error) => {
        console.error('Could not provision administrator:', error.message);
        process.exitCode = 1;
    });
}

module.exports = { createAdmin };
