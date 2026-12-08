const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { HttpError } = require('./errors');

const PASSWORD_ROUNDS = 12;
const JWT_ISSUER = 'my-project-ecom';
const JWT_AUDIENCE = 'my-project-ecom-client';
const BCRYPT_MAX_PASSWORD_BYTES = 72;

function isValidPassword(password, minimumCharacters = 12) {
    return typeof password === 'string' &&
        Array.from(password).length >= minimumCharacters &&
        Buffer.byteLength(password, 'utf8') <= BCRYPT_MAX_PASSWORD_BYTES;
}

function createAuthService(db, secret) {
    if (!secret || secret.length < 32 || secret.includes('replace_with')) {
        throw new Error('Set JWT_SECRET to a private random value of at least 32 characters.');
    }

    function createToken(user) {
        return jwt.sign(
            { sub: String(user.id) },
            secret,
            {
                algorithm: 'HS256',
                audience: JWT_AUDIENCE,
                expiresIn: '1h',
                issuer: JWT_ISSUER,
            },
        );
    }

    return {
        async register({ name, username, email, password }) {
            if (!isValidPassword(password)) {
                throw new HttpError(
                    400,
                    'Password must be at least 12 characters and no more than 72 UTF-8 bytes.',
                    'INVALID_PASSWORD',
                );
            }
            const passwordHash = await bcrypt.hash(password, PASSWORD_ROUNDS);
            try {
                const [result] = await db.execute(
                    'INSERT INTO ecom_users (name, username, email, password_hash) VALUES (?, ?, ?, ?)',
                    [name, username, email, passwordHash],
                );
                const user = { id: result.insertId, name, username, email };
                return { user, token: createToken(user) };
            } catch (error) {
                if (error.code === 'ER_DUP_ENTRY') {
                    throw new HttpError(409, 'That username or email is already in use.', 'ACCOUNT_ALREADY_EXISTS');
                }
                throw error;
            }
        },

        async login({ username, password }) {
            if (!isValidPassword(password, 1)) {
                throw new HttpError(400, 'Enter a valid email or username and password.', 'INVALID_LOGIN');
            }
            const [rows] = await db.execute(
                `SELECT u.id, u.name, u.email, u.password_hash,
                        EXISTS (SELECT 1 FROM ecom_admins a WHERE a.user_id = u.id) AS is_admin
                 FROM ecom_users u WHERE u.username = ? LIMIT 1`,
                [username],
            );
            const userRecord = rows[0];
            if (!userRecord || !(await bcrypt.compare(password, userRecord.password_hash))) {
                throw new HttpError(401, 'Username/or password is incorrect.', 'INVALID_CREDENTIALS');
            }

            const user = {
                id: userRecord.id,
                name: userRecord.name,
                username: userRecord.username,
                email: userRecord.email,
                isAdmin: Boolean(userRecord.is_admin),
            };
            return { user, token: createToken(user) };
        },

        async userForToken(token) {
            let payload;
            try {
                payload = jwt.verify(token, secret, {
                    algorithms: ['HS256'],
                    audience: JWT_AUDIENCE,
                    issuer: JWT_ISSUER,
                });
            } catch {
                throw new HttpError(401, 'Your session has expired. Please sign in again.', 'INVALID_TOKEN');
            }

            const [rows] = await db.execute(
                `SELECT u.id, u.name, u.username, 
                        EXISTS (SELECT 1 FROM ecom_admins a WHERE a.user_id = u.id) AS is_admin
                 FROM ecom_users u WHERE u.id = ? LIMIT 1`,
                [payload.sub],
            );
            if (!rows[0]) {
                throw new HttpError(401, 'Your account could not be found. Please sign in again.', 'ACCOUNT_NOT_FOUND');
            }
            return { ...rows[0], isAdmin: Boolean(rows[0].is_admin) };
        },
    };
}

module.exports = { createAuthService, isValidPassword };
