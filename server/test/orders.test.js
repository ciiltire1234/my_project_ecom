const assert = require('node:assert/strict');
const { test } = require('node:test');
const { calculateOrderLines, createOrderService } = require('../orders');

test('checkout prices are calculated from product data, including discounts', () => {
    const lines = calculateOrderLines(
        [{ productId: 4, quantity: 2 }],
        [{
            id: 4,
            product_name: 'Headphones',
            product_image: 'headphones.jpg',
            price: '100.00',
            discount: '15.00',
            quantity: 5,
        }],
    );
    assert.equal(lines[0].unitPrice, 85);
    assert.equal(lines[0].lineTotal, 170);
});

test('checkout refuses an order larger than available stock', () => {
    assert.throws(
        () => calculateOrderLines(
            [{ productId: 4, quantity: 3 }],
            [{ id: 4, product_name: 'Headphones', price: '100.00', discount: 0, quantity: 2 }],
        ),
        (error) => error.code === 'INSUFFICIENT_STOCK' && error.status === 409,
    );
});

test('checkout refuses products missing from the database', () => {
    assert.throws(
        () => calculateOrderLines([{ productId: 404, quantity: 1 }], []),
        (error) => error.code === 'PRODUCT_NOT_FOUND' && error.status === 404,
    );
});

test('checkout rejects a total that changed before order creation', async () => {
    const database = createFakeOrderDatabase({
        id: 8,
        product_name: 'Headphones',
        product_image: 'headphones.jpg',
        price: '100.00',
        discount: '0.00',
        size: 'Small, Medium',
        quantity: 3,
    });
    const service = createOrderService(database, { paymentMode: 'test' });
    await assert.rejects(
        service.create({
            userId: 2,
            customer: validCustomer,
            items: [{ productId: 8, size: 'Small', quantity: 1 }],
            expectedTotal: 1,
        }),
        (error) => error.code === 'PRICE_CHANGED' && error.status === 409,
    );
    assert.equal(database.state.quantity, 3);
    assert.equal(database.state.rolledBack, true);
});

test('test-mode purchase commits the order and decrements product inventory', async () => {
    const database = createFakeOrderDatabase({
        id: 8,
        product_name: 'Headphones',
        product_image: 'headphones.jpg',
        price: '100.00',
        discount: '10.00',
        size: 'Small, Medium',
        quantity: 3,
    });
    const service = createOrderService(database, { paymentMode: 'test' });
    const order = await service.create({
        userId: 2,
        customer: validCustomer,
        items: [{ productId: 8, size: 'Medium', quantity: 2 }],
        expectedTotal: 180,
    });
    assert.equal(order.status, 'paid_test');
    assert.equal(order.paymentStatus, 'test_paid');
    assert.equal(order.testMode, true);
    assert.equal(order.customerName, 'Test User');
    assert.equal(order.customerPhone, '123456789');
    assert.equal(order.deliveryMethod, 'pickup');
    assert.equal(database.state.orderValues[11], 'pickup');
    assert.equal(database.state.quantity, 1);
    assert.equal(database.state.committed, true);
});

test('pending orders do not change inventory', async () => {
    const database = createFakeOrderDatabase({
        id: 8,
        product_name: 'Headphones',
        product_image: 'headphones.jpg',
        price: '100.00',
        discount: '0.00',
        size: 'Small, Medium',
        quantity: 3,
    });
    const service = createOrderService(database, { paymentMode: 'pending' });
    const order = await service.create({
        userId: 2,
        customer: validCustomer,
        items: [{ productId: 8, size: 'Small', quantity: 1 }],
        expectedTotal: 100,
    });
    assert.equal(order.status, 'awaiting_payment');
    assert.equal(order.testMode, false);
    assert.equal(order.deliveryMethod, 'pickup');
    assert.equal(database.state.quantity, 3);
    assert.equal(database.state.committed, true);
});

test('checkout limits combined sizes to the product stock', () => {
    assert.throws(
        () => calculateOrderLines(
            [
                { productId: 8, size: 'Small', quantity: 2 },
                { productId: 8, size: 'Medium', quantity: 2 },
            ],
            [{
                id: 8,
                product_name: 'Headphones',
                price: 100,
                discount: 0,
                size: 'Small, Medium',
                quantity: 3,
            }],
        ),
        (error) => error.code === 'INSUFFICIENT_STOCK' && error.status === 409,
    );
});

const validCustomer = {
    deliveryMethod: 'pickup',
    name: 'Test User',
    email: 'test@example.com',
    phone: '123456789',
    address: '1 Test Street',
    city: 'Test City',
    country: 'Test Country',
};

function createFakeOrderDatabase(product) {
    const state = { quantity: product.quantity, committed: false, rolledBack: false, orderValues: null };
    const connection = {
        async beginTransaction() {},
        async commit() { state.committed = true; },
        async rollback() { state.rolledBack = true; },
        release() {},
        async execute(sql, values) {
            if (sql.startsWith('SELECT id, product_name')) {
                return [[{ ...product, quantity: state.quantity }]];
            }
            if (sql.startsWith('INSERT INTO ecom_orders')) {
                state.orderValues = values;
                return [{ insertId: 9 }];
            }
            if (sql.startsWith('UPDATE products')) {
                const quantity = values[0];
                if (state.quantity < quantity) return [{ affectedRows: 0 }];
                state.quantity -= quantity;
                return [{ affectedRows: 1 }];
            }
            if (sql.startsWith('INSERT INTO ecom_order_items')) return [{ affectedRows: 1 }];
            throw new Error(`Unexpected SQL in test: ${sql}`);
        },
    };
    return {
        state,
        async getConnection() { return connection; },
    };
}
