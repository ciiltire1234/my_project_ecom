const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { createApp } = require('../app');
const { HttpError } = require('../errors');

let server;
let baseUrl;
let receivedOrder;
let insertedProduct;
let capturedLogin;
let capturedRegistration;
let adminOrderRows = [];
let adminOrderReadCount = 0;

const app = createApp({
    db: {
        async execute(sql, values) {
            if (sql.startsWith('INSERT INTO products')) {
                insertedProduct = values;
                return [{ insertId: 42 }];
            }
            if (sql.startsWith('SELECT o.id AS orderId')) {
                adminOrderReadCount += 1;
                return [adminOrderRows];
            }
            return [[{ id: 1, product_name: 'Test product' }]];
        },
    },
    authService: {
        async userForToken(token) {
            if (token === 'admin-test-token') {
                return { id: 8, name: 'Admin User', email: 'admin@example.com', isAdmin: true };
            }
            if (token !== 'valid-test-token') {
                throw new HttpError(401, 'Sign in to continue.', 'AUTHENTICATION_REQUIRED');
            }
            return { id: 7, name: 'Test User', email: 'test@example.com', isAdmin: false };
        },
        async register(input) {
            capturedRegistration = input;
            return { user: { id: 7, name: 'Test User', email: 'test@example.com' }, token: 'valid-test-token' };
        },
        async login(input) {
            capturedLogin = input;
            return { user: { id: 7, name: 'Test User', email: 'test@example.com' }, token: 'valid-test-token' };
        },
    },
    orderService: {
        async create(order) {
            receivedOrder = order;
            return {
                orderCode: 'test-order-code',
                customerName: order.customer.name,
                customerPhone: order.customer.phone,
                deliveryMethod: order.customer.deliveryMethod,
                subtotal: 12.5,
                status: 'awaiting_payment',
                paymentStatus: 'not_configured',
                items: order.items,
            };
        },
    },
});

before(async () => {
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
    });
});

test('products API returns the product list', async () => {
    const response = await fetch(`${baseUrl}/api/products`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), [{ id: 1, product_name: 'Test product' }]);
});

test('only admins can read the customer order report', async () => {
    adminOrderRows = [{
        orderId: 19,
        orderCode: 'order-19-code',
        customerName: 'Test User',
        customerPhone: '123456789',
        subtotal: '125.00',
        status: 'awaiting_payment',
        paymentStatus: 'not_configured',
        deliveryMethod: 'pickup',
        createdAt: '2026-12-06T10:00:00.000Z',
        productName: 'Headphones',
        quantity: 2,
        size: 'Medium',
        unitPrice: '62.50',
    }];
    adminOrderReadCount = 0;
    const denied = await fetch(`${baseUrl}/api/admin/orders`, {
        headers: { authorization: 'Bearer valid-test-token' },
    });
    assert.equal(denied.status, 403);
    assert.equal(adminOrderReadCount, 0);

    const response = await fetch(`${baseUrl}/api/admin/orders`, {
        headers: { authorization: 'Bearer admin-test-token' },
    });
    assert.equal(response.status, 200);
    const { orders } = await response.json();
    assert.equal(adminOrderReadCount, 1);
    assert.equal(orders[0].customerPhone, '123456789');
    assert.equal(orders[0].deliveryMethod, 'pickup');
    assert.deepEqual(orders[0].items, [{
        productName: 'Headphones',
        quantity: 2,
        size: 'Medium',
        unitPrice: '62.50',
    }]);
});

test('only admins can upload product images', async () => {
    const response = await fetch(`${baseUrl}/api/admin/product-images`, { method: 'POST' });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).code, 'AUTHENTICATION_REQUIRED');
});

test('admins can upload a valid image which is saved for product use', async () => {
    const imageBytes = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lTkAAAAASUVORK5CYII=',
        'base64',
    );
    const form = new FormData();
    form.append('image', new Blob([imageBytes], { type: 'image/png' }), 'tiny.png');
    let imagePath;
    try {
        const response = await fetch(`${baseUrl}/api/admin/product-images`, {
            method: 'POST',
            headers: { authorization: 'Bearer admin-test-token' },
            body: form,
        });
        assert.equal(response.status, 201);
        const { filename } = await response.json();
        assert.match(filename, /^product-[a-f0-9-]+\.png$/);
        imagePath = path.join(__dirname, '..', '..', 'src', filename);
        assert.deepEqual(await fs.readFile(imagePath), imageBytes);
    } finally {
        if (imagePath) {
            await fs.unlink(imagePath).catch((error) => {
                if (error.code !== 'ENOENT') throw error;
            });
        }
    }
});

test('product image upload rejects files with invalid image data', async () => {
    const form = new FormData();
    form.append('image', new Blob(['not an image'], { type: 'image/png' }), 'fake.png');
    const response = await fetch(`${baseUrl}/api/admin/product-images`, {
        method: 'POST',
        headers: { authorization: 'Bearer admin-test-token' },
        body: form,
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'INVALID_IMAGE_CONTENT');
});

test('admin login accepts a username identifier', async () => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'ciilitire', password: 'a-strong-password' }),
    });
    assert.equal(response.status, 200);
    assert.equal(capturedLogin.username, 'ciilitire');
});

test('registration accepts a five-character password', async () => {
    capturedRegistration = undefined;
    const response = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            name: 'Test User',
            username: 'testuser',
            email: 'test@example.com',
            password: 'abcde',
        }),
    });
    assert.equal(response.status, 201);
    assert.equal(capturedRegistration.password, 'abcde');
});

test('registration rejects passwords shorter than five characters', async () => {
    capturedRegistration = undefined;
    const response = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            name: 'Test User',
            username: 'testuser',
            email: 'test@example.com',
            password: 'abcd',
        }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'INVALID_PASSWORD');
    assert.equal(capturedRegistration, undefined);
});

test('registration rejects passwords over bcrypt’s UTF-8 byte limit', async () => {
    capturedRegistration = undefined;
    const response = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            name: 'Test User',
            username: 'testuser',
            email: 'test@example.com',
            password: '😀'.repeat(19),
        }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'INVALID_PASSWORD');
    assert.equal(capturedRegistration, undefined);
});

test('checkout rejects unauthenticated requests', async () => {
    const response = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items: [], customer: {} }),
    });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).code, 'AUTHENTICATION_REQUIRED');
});

test('checkout rejects invalid quantities without calling the order service', async () => {
    receivedOrder = undefined;
    const response = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: 'Bearer valid-test-token',
        },
        body: JSON.stringify({
            items: [{ productId: 1, quantity: -2 }],
            expectedTotal: 0,
            customer: {
                deliveryMethod: 'pickup',
                name: 'Test User',
                email: 'test@example.com',
                phone: '123456789',
                address: '1 Test Street',
                city: 'Test City',
                country: 'Test Country',
            },
        }),
    });
    assert.equal(response.status, 400);
    assert.equal(receivedOrder, undefined);
});

test('checkout passes validated customer and cart data to the order service', async () => {
    const response = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: 'Bearer valid-test-token',
        },
        body: JSON.stringify({
            items: [{ productId: 1, quantity: 2 }],
            expectedTotal: 12.5,
            customer: {
                deliveryMethod: 'delivery',
                name: ' Test User ',
                email: 'TEST@example.com',
                phone: '123456789',
                address: '1 Test Street',
                city: 'Test City',
                country: 'Test Country',
            },
        }),
    });
    assert.equal(response.status, 201);
    assert.equal(receivedOrder.userId, 7);
    assert.deepEqual(receivedOrder.items, [{ productId: 1, quantity: 2, size: '' }]);
    assert.equal(receivedOrder.customer.name, 'Test User');
    assert.equal(receivedOrder.customer.email, 'TEST@example.com');
    assert.equal(receivedOrder.customer.deliveryMethod, 'delivery');
    const { order } = await response.json();
    assert.equal(order.paymentStatus, 'not_configured');
    assert.equal(order.customerPhone, '123456789');
    assert.equal(order.deliveryMethod, 'delivery');
});

test('checkout rejects unsupported delivery methods', async () => {
    receivedOrder = undefined;
    const response = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: 'Bearer valid-test-token',
        },
        body: JSON.stringify({
            items: [{ productId: 1, quantity: 1 }],
            expectedTotal: 12.5,
            customer: {
                deliveryMethod: 'courier',
                name: 'Test User',
                email: 'test@example.com',
                phone: '123456789',
                address: '1 Test Street',
                city: 'Test City',
                country: 'Test Country',
            },
        }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'INVALID_DELIVERY_METHOD');
    assert.equal(receivedOrder, undefined);
});

test('regular users cannot create products', async () => {
    insertedProduct = undefined;
    const response = await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: 'Bearer valid-test-token',
        },
        body: JSON.stringify({
            product_name: 'Test phone',
            cat: 'Phones',
            price: 99,
            discount: 0,
            quantity: 3,
            product_image: 'image_1.jpg',
        }),
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'ADMIN_REQUIRED');
    assert.equal(insertedProduct, undefined);
});

test('admins can create products using server-validated values', async () => {
    insertedProduct = undefined;
    const response = await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: 'Bearer admin-test-token',
        },
        body: JSON.stringify({
            product_name: ' Test phone ',
            cat: 'Phones',
            price: '99.9',
            discount: '10',
            size: 'Small',
            quantity: '3',
            product_image: 'image_1.jpg',
        }),
    });
    assert.equal(response.status, 201);
    assert.equal(insertedProduct[2], 'Test phone');
    assert.equal(insertedProduct[3], '99.90');
    assert.equal(insertedProduct[4], '10.00');
    assert.equal(insertedProduct[5], 'Small');
    assert.equal((await response.json()).id, 42);
});

test('admins cannot create products with multiple sizes', async () => {
    insertedProduct = undefined;
    const response = await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: 'Bearer admin-test-token',
        },
        body: JSON.stringify({
            product_name: 'Test shirt',
            cat: 'Clothing',
            price: 99,
            discount: 0,
            size: 'Small, Large',
            quantity: 3,
            product_image: 'image_1.jpg',
        }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'INVALID_SIZE');
    assert.equal(insertedProduct, undefined);
});

test('admins must assign a size to each product', async () => {
    insertedProduct = undefined;
    const response = await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: 'Bearer admin-test-token',
        },
        body: JSON.stringify({
            product_name: 'Test shirt',
            cat: 'Clothing',
            price: 99,
            discount: 0,
            quantity: 3,
            product_image: 'image_1.jpg',
        }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'INVALID_SIZE');
    assert.equal(insertedProduct, undefined);
});

test('admin product endpoint rejects unsafe image paths', async () => {
    const response = await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: 'Bearer admin-test-token',
        },
        body: JSON.stringify({
            product_name: 'Test phone',
            cat: 'Phones',
            price: 99,
            discount: 0,
            size: 'Small',
            quantity: 3,
            product_image: '..\\image_1.jpg',
        }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'INVALID_IMAGE');
});

test('login requests are rate limited', async () => {
    let response;
    for (let attempt = 0; attempt < 11; attempt += 1) {
        response = await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ username: 'testuser', password: 'a-strong-password' }),
        });
        if (response.status === 429) break;
    }
    assert.equal(response.status, 429);
    assert.equal((await response.json()).code, 'RATE_LIMITED');
});

test('registration requests are rate limited', async () => {
    let response;
    for (let attempt = 0; attempt < 6; attempt += 1) {
        response = await fetch(`${baseUrl}/api/auth/register`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                name: 'Test User',
                username: 'testuser',
                email: 'test@example.com',
                password: 'a-strong-password',
            }),
        });
        if (response.status === 429) break;
    }
    assert.equal(response.status, 429);
    assert.equal((await response.json()).code, 'RATE_LIMITED');
});
