const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { test } = require('node:test');
const { createAuthService, isValidPassword } = require('../auth');
const { HttpError } = require('../errors');

const SECRET = 'a-private-test-secret-that-is-long-enough';

test('password validation uses character count and bcrypt UTF-8 byte limit', () => {
    assert.equal(isValidPassword('correct-horse-battery'), true);
    assert.equal(isValidPassword('abcde'), true);
    assert.equal(isValidPassword('abcd'), false);
    assert.equal(isValidPassword('😀'.repeat(19)), false);
    assert.equal(isValidPassword('é'.repeat(36)), true);
    assert.equal(isValidPassword('abcde', 12), false);
});

test('tokens are issued and verified with the expected claims and algorithm', async () => {
    const db = {
        async execute(sql) {
            if (sql.startsWith('INSERT INTO ecom_users')) return [{ insertId: 7 }];
            return [[{
                id: 7,
                name: 'Test User',
                username: 'testuser',
                is_admin: 0,
            }]];
        },
    };
    const auth = createAuthService(db, SECRET);
    const { token } = await auth.register({
        name: 'Test User',
        username: 'testuser',
        email: 'test@example.com',
        password: 'a-strong-password',
    });
    const decoded = jwt.decode(token, { complete: true });

    assert.equal(decoded.header.alg, 'HS256');
    assert.equal(decoded.payload.iss, 'my-project-ecom');
    assert.equal(decoded.payload.aud, 'my-project-ecom-client');
    assert.equal((await auth.userForToken(token)).isAdmin, false);
});

test('token verification rejects legacy tokens and other signing algorithms', async () => {
    const auth = createAuthService({ async execute() { return [[]]; } }, SECRET);
    const legacyToken = jwt.sign({ sub: '7' }, SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    const otherAlgorithmToken = jwt.sign(
        { sub: '7' },
        SECRET,
        {
            algorithm: 'HS384',
            audience: 'my-project-ecom-client',
            expiresIn: '1h',
            issuer: 'my-project-ecom',
        },
    );

    for (const token of [legacyToken, otherAlgorithmToken]) {
        await assert.rejects(
            auth.userForToken(token),
            (error) => error instanceof HttpError && error.code === 'INVALID_TOKEN',
        );
    }
});
