const { randomUUID } = require('crypto');
const { HttpError } = require('./errors');

function calculateOrderLines(requestedItems, products) {
    const productsById = new Map(products.map((product) => [Number(product.id), product]));
    const quantityByProduct = new Map();
    for (const item of requestedItems) {
        quantityByProduct.set(
            item.productId,
            (quantityByProduct.get(item.productId) || 0) + item.quantity,
        );
    }

    return requestedItems.map((item) => {
        const { productId, quantity } = item;
        const product = productsById.get(productId);
        if (!product) {
            throw new HttpError(404, `Product ${productId} is no longer available.`, 'PRODUCT_NOT_FOUND');
        }

        const stock = Number(product.quantity);
        if (!Number.isInteger(stock) || stock < quantityByProduct.get(productId)) {
            throw new HttpError(409, `${product.product_name} does not have enough stock.`, 'INSUFFICIENT_STOCK');
        }
        const availableSizes = typeof product.size === 'string'
            ? product.size.split(',').map((size) => size.trim()).filter(Boolean)
            : [];
        if ((availableSizes.length && !availableSizes.includes(item.size)) ||
            (!availableSizes.length && item.size)) {
            throw new HttpError(400, `Choose an available size for ${product.product_name}.`, 'INVALID_SIZE');
        }

        const price = Number(product.price);
        const discount = Number(product.discount) || 0;
        if (!Number.isFinite(price) || price < 0 || !Number.isFinite(discount) || discount < 0 || discount > 100) {
            throw new HttpError(500, 'A product has invalid price data.', 'INVALID_PRODUCT_PRICE');
        }

        const unitPrice = Math.round(price * (1 - discount / 100) * 100) / 100;
        return {
            productId,
            productName: product.product_name,
            productImage: product.product_image,
            size: item.size || '',
            unitPrice,
            quantity,
            lineTotal: Math.round(unitPrice * quantity * 100) / 100,
        };
    });
}

function createOrderService(db, { paymentMode = 'pending' } = {}) {
    if (!['test', 'pending'].includes(paymentMode)) {
        throw new Error('PAYMENT_MODE must be either "test" or "pending".');
    }

    return {
        async create({ userId, customer, items, expectedTotal }) {
            const connection = await db.getConnection();
            let transactionStarted = false;
            try {
                await connection.beginTransaction();
                transactionStarted = true;
                const products = [];
                for (const item of items) {
                    const [rows] = await connection.execute(
                        'SELECT id, product_name, product_image, price, discount, size, quantity FROM products WHERE id = ? FOR UPDATE',
                        [item.productId],
                    );
                    if (rows[0]) products.push(rows[0]);
                }

                const lines = calculateOrderLines(items, products);
                const subtotal = Math.round(
                    lines.reduce((sum, line) => sum + line.lineTotal, 0) * 100,
                ) / 100;
                if (Math.round(expectedTotal * 100) !== Math.round(subtotal * 100)) {
                    throw new HttpError(409, 'Product prices changed. Review the updated total and try again.', 'PRICE_CHANGED');
                }
                const orderCode = randomUUID();
                const [orderResult] = await connection.execute(
                    `INSERT INTO ecom_orders
                        (order_code, user_id, customer_name, customer_email, customer_phone,
                         shipping_address, shipping_city, shipping_country, subtotal, status, payment_status, delivery_method)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        orderCode,
                        userId,
                        customer.name,
                        customer.email,
                        customer.phone,
                        customer.address,
                        customer.city,
                        customer.country,
                        subtotal.toFixed(2),
                        paymentMode === 'test' ? 'paid_test' : 'awaiting_payment',
                        paymentMode === 'test' ? 'test_paid' : 'not_configured',
                        customer.deliveryMethod,
                    ],
                );

                for (const line of lines) {
                    if (paymentMode === 'test') {
                        const [stockResult] = await connection.execute(
                            'UPDATE products SET quantity = quantity - ? WHERE id = ? AND quantity >= ?',
                            [line.quantity, line.productId, line.quantity],
                        );
                        if (stockResult.affectedRows !== 1) {
                            throw new HttpError(409, `${line.productName} no longer has enough stock.`, 'INSUFFICIENT_STOCK');
                        }
                    }
                    await connection.execute(
                        `INSERT INTO ecom_order_items
                            (order_id, product_id, product_name, product_image, unit_price, quantity, size)
                         VALUES (?, ?, ?, ?, ?, ?, ?)`,
                        [
                            orderResult.insertId,
                            line.productId,
                            line.productName,
                            line.productImage || '',
                            line.unitPrice.toFixed(2),
                            line.quantity,
                            line.size,
                        ],
                    );
                }

                await connection.commit();
                return {
                    orderCode,
                    customerName: customer.name,
                    customerPhone: customer.phone,
                    deliveryMethod: customer.deliveryMethod,
                    subtotal,
                    status: paymentMode === 'test' ? 'paid_test' : 'awaiting_payment',
                    paymentStatus: paymentMode === 'test' ? 'test_paid' : 'not_configured',
                    testMode: paymentMode === 'test',
                    items: lines,
                };
            } catch (error) {
                if (transactionStarted) await connection.rollback();
                throw error;
            } finally {
                connection.release();
            }
        },
    };
}

module.exports = { calculateOrderLines, createOrderService };
