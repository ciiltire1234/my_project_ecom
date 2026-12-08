const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const { HttpError } = require('./errors');
const { isValidPassword } = require('./auth');

const loginRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many sign-in attempts. Please try again later.', code: 'RATE_LIMITED' },
});
const registrationRateLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many registration attempts. Please try again later.', code: 'RATE_LIMITED' },
});

const productImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter(req, file, callback) {
        const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
        if (!allowedTypes.has(file.mimetype)) {
            callback(new HttpError(400, 'Choose a PNG, JPG, GIF, or WebP image.', 'INVALID_IMAGE_TYPE'));
            return;
        }
        callback(null, true);
    },
});

function createApp({ db, authService, orderService, allowedOrigins = ['http://localhost:5173'] }) {
    const app = express();
    const origins = new Set(allowedOrigins);

    app.use(cors({
        origin(origin, callback) {
            if (!origin || origins.has(origin)) return callback(null, true);
            return callback(new HttpError(403, 'This origin is not allowed.', 'ORIGIN_NOT_ALLOWED'));
        },
    }));
    app.use(express.json({ limit: '20kb' }));
    app.use(express.urlencoded({ extended: true, limit: '20kb' }));
    app.use('/images', express.static(path.join(__dirname, '..', 'src')));
    app.use('/media', express.static(path.join(__dirname, '..', 'src')));

    app.get('/api/config', (req, res) => {
        res.json({ paymentMode: process.env.PAYMENT_MODE === 'test' ? 'test' : 'pending' });
    });

    app.get('/', (req, res) => {
        res.send('Electro_Ecom API is Running!');
    });

    app.get('/api/products', async (req, res) => {
        const limit = req.query.limit === undefined ? null : Number(req.query.limit);
        if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)) {
            throw new HttpError(400, 'Product limit must be a whole number between 1 and 100.', 'INVALID_LIMIT');
        }
        const [products] = limit === null
            ? await db.execute('SELECT * FROM products ORDER BY id DESC')
            : await db.execute('SELECT * FROM products ORDER BY id DESC LIMIT ?', [limit]);
        res.json(products);
    });

    app.get('/api/admin/dashboard', async (req, res) => {
        await requireAdmin(req, authService);
        const [rows] = await db.execute(
            `SELECT COUNT(*) AS totalProducts,
                    COALESCE(SUM(quantity), 0) AS totalStock,
                    COALESCE(SUM(CASE WHEN quantity = 0 THEN 1 ELSE 0 END), 0) AS soldOutProducts
             FROM products`,
        );
        res.json(rows[0]);
    });

    app.get('/api/admin/orders', async (req, res) => {
        await requireAdmin(req, authService);
        const [rows] = await db.execute(
            `SELECT o.id AS orderId, o.order_code AS orderCode,
                    o.customer_name AS customerName,
                    o.customer_phone AS customerPhone, o.subtotal,
                    o.status, o.payment_status AS paymentStatus, o.created_at AS createdAt,
                    o.delivery_method AS deliveryMethod,
                    i.product_name AS productName, i.quantity, i.size, i.unit_price AS unitPrice
             FROM (
                SELECT id, order_code, customer_name, customer_phone,
                       subtotal, status, payment_status, delivery_method, created_at
                FROM ecom_orders
                ORDER BY created_at DESC, id DESC
                LIMIT 50
             ) o
             LEFT JOIN ecom_order_items i ON i.order_id = o.id
             ORDER BY o.created_at DESC, o.id DESC, i.id ASC`,
        );
        const ordersById = new Map();
        for (const row of rows) {
            const id = Number(row.orderId);
            let order = ordersById.get(id);
            if (!order) {
                order = {
                    id,
                    orderCode: row.orderCode,
                    customerName: row.customerName,
                    customerPhone: row.customerPhone,
                    subtotal: row.subtotal,
                    status: row.status,
                    paymentStatus: row.paymentStatus,
                    deliveryMethod: row.deliveryMethod,
                    createdAt: row.createdAt,
                    items: [],
                };
                ordersById.set(id, order);
            }
            if (row.productName !== null && row.productName !== undefined) {
                order.items.push({
                    productName: row.productName,
                    quantity: Number(row.quantity),
                    size: row.size,
                    unitPrice: row.unitPrice,
                });
            }
        }
        res.json({ orders: Array.from(ordersById.values()) });
    });

    app.post('/api/admin/product-images',
        async (req, res, next) => {
            await requireAdmin(req, authService);
            next();
        },
        productImageUpload.single('image'),
        async (req, res) => {
            if (!req.file) {
                throw new HttpError(400, 'Choose a product image to upload.', 'IMAGE_REQUIRED');
            }
            const imageType = identifyImageType(req.file.buffer);
            if (!imageType || imageType.mimeType !== req.file.mimetype) {
                throw new HttpError(400, 'The selected file is not a valid supported image.', 'INVALID_IMAGE_CONTENT');
            }

            const filename = `product-${randomUUID()}.${imageType.extension}`;
            const imagePath = path.join(__dirname, '..', 'src', filename);
            await fs.promises.writeFile(imagePath, req.file.buffer, { flag: 'wx' });
            res.status(201).json({ filename });
        },
    );

    app.post('/api/products', async (req, res) => {
        await requireAdmin(req, authService);
        const product = normalizeProduct(req.body);
        const [result] = await db.execute(
            `INSERT INTO products
                (product_image, cat, product_name, price, discount, size, quantity)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                product.product_image,
                product.cat,
                product.product_name,
                product.price,
                product.discount,
                product.size,
                product.quantity,
            ],
        );
        res.status(201).json({ id: result.insertId, ...product });
    });

    app.put('/api/products/:id', async (req, res) => {
        await requireAdmin(req, authService);
        const id = parseProductId(req.params.id);
        const product = normalizeProduct(req.body);
        const [result] = await db.execute(
            `UPDATE products
             SET product_image = ?, cat = ?, product_name = ?, price = ?, discount = ?, size = ?, quantity = ?
             WHERE id = ?`,
            [
                product.product_image,
                product.cat,
                product.product_name,
                product.price,
                product.discount,
                product.size,
                product.quantity,
                id,
            ],
        );
        if (result.affectedRows === 0) {
            const [rows] = await db.execute('SELECT id FROM products WHERE id = ? LIMIT 1', [id]);
            if (!rows[0]) throw new HttpError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');
        }
        res.json({ id, ...product });
    });

    app.delete('/api/products/:id', async (req, res) => {
        await requireAdmin(req, authService);
        const id = parseProductId(req.params.id);
        const [result] = await db.execute('DELETE FROM products WHERE id = ?', [id]);
        if (result.affectedRows === 0) {
            throw new HttpError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');
        }
        res.status(204).end();
    });

    app.post('/api/auth/register', registrationRateLimit, async (req, res) => {
        const { name, username, email, password } = req.body || {};
        const cleanName = typeof name === 'string' ? name.trim() : '';
        const cleanUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
        const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
        if (cleanName.length < 2 || cleanName.length > 120) {
            throw new HttpError(400, 'Name must be between 2 and 120 characters.', 'INVALID_NAME');
        }
        if (!/^[a-z0-9._-]{3,80}$/i.test(cleanUsername)) {
            throw new HttpError(400, 'Username must be 3–80 letters, numbers, dots, underscores, or hyphens.', 'INVALID_USERNAME');
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 254) {
            throw new HttpError(400, 'Enter a valid email address.', 'INVALID_EMAIL');
        }
        if (!isValidPassword(password)) {
            throw new HttpError(
                400,
                'Password must be at least 12 characters and no more than 72 UTF-8 bytes.',
                'INVALID_PASSWORD',
            );
        }

        const result = await authService.register({
            name: cleanName,
            username: cleanUsername,
            email: cleanEmail,
            password,
        });
        res.status(201).json(result);
    });

    app.post('/api/auth/login', loginRateLimit, async (req, res) => {
        const { username, password } = req.body || {};
        const cleanUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
        if (!/^[a-z0-9._-]{3,80}$/i.test(cleanUsername) || !isValidPassword(password, 1)) {
            throw new HttpError(400, 'Enter a valid username and password.', 'INVALID_LOGIN');
        }
        res.json(await authService.login({ username: cleanUsername, password }));
    });

    app.get('/api/auth/me', async (req, res) => {
        res.json({ user: await requireUser(req, authService) });
    });

    app.post('/api/orders', async (req, res) => {
        const user = await requireUser(req, authService);
        const { items, customer, expectedTotal } = req.body || {};
        if (!Array.isArray(items) || items.length < 1 || items.length > 50) {
            throw new HttpError(400, 'Your cart must contain between 1 and 50 products.', 'INVALID_ITEMS');
        }
        const confirmedTotal = Number(expectedTotal);
        if (!Number.isFinite(confirmedTotal) || confirmedTotal < 0) {
            throw new HttpError(400, 'Confirm the displayed purchase total.', 'INVALID_TOTAL');
        }

        const seen = new Set();
        const normalizedItems = items.map((item) => {
            const productId = Number(item && item.productId);
            const quantity = Number(item && item.quantity);
            const size = typeof (item && item.size) === 'string' ? item.size.trim() : '';
            if (!Number.isSafeInteger(productId) || productId < 1 ||
                !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 50) {
                throw new HttpError(400, 'Each item must have a valid product ID and quantity (1–50).', 'INVALID_ITEM');
            }
            const cartKey = `${productId}:${size.toLowerCase()}`;
            if (seen.has(cartKey)) {
                throw new HttpError(400, 'Each product and size may only appear once in the cart.', 'DUPLICATE_ITEM');
            }
            seen.add(cartKey);
            return { productId, quantity, size };
        });

        const cleanCustomer = normalizeCustomer(customer);
        const order = await orderService.create({
            userId: user.id,
            customer: cleanCustomer,
            items: normalizedItems,
            expectedTotal: Math.round(confirmedTotal * 100) / 100,
        });
        res.status(201).json({ order });
    });

    app.use((error, req, res, next) => {
        if (res.headersSent) return next(error);
        const isUploadError = error instanceof multer.MulterError;
        const status = isUploadError
            ? error.code === 'LIMIT_FILE_SIZE' ? 413 : 400
            : Number.isInteger(error.status) ? error.status : 500;
        if (status >= 500) console.error(error);
        res.status(status).json({
            message: status >= 500
                ? 'An unexpected server error occurred.'
                : isUploadError && error.code === 'LIMIT_FILE_SIZE'
                    ? 'Product images must be 5 MB or smaller.'
                    : error.message,
            ...(error.code ? { code: error.code } : {}),
        });
    });

    return app;
}

function identifyImageType(buffer) {
    if (buffer.length >= 8 &&
        buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        return { mimeType: 'image/png', extension: 'png' };
    }
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return { mimeType: 'image/jpeg', extension: 'jpg' };
    }
    if (buffer.length >= 6 && /^GIF8[79]a$/.test(buffer.toString('ascii', 0, 6))) {
        return { mimeType: 'image/gif', extension: 'gif' };
    }
    if (buffer.length >= 12 &&
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP') {
        return { mimeType: 'image/webp', extension: 'webp' };
    }
    return null;
}

async function requireUser(req, authService) {
    const authorization = req.get('authorization') || '';
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) throw new HttpError(401, 'Sign in to continue.', 'AUTHENTICATION_REQUIRED');
    return authService.userForToken(match[1]);
}

async function requireAdmin(req, authService) {
    const user = await requireUser(req, authService);
    if (!user.isAdmin) throw new HttpError(403, 'Administrator access is required.', 'ADMIN_REQUIRED');
    return user;
}

function parseProductId(value) {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) {
        throw new HttpError(400, 'Product ID must be a positive integer.', 'INVALID_PRODUCT_ID');
    }
    return id;
}

function normalizeProduct(input) {
    const body = input && typeof input === 'object' ? input : {};
    const productName = typeof body.product_name === 'string' ? body.product_name.trim() : '';
    const category = typeof body.cat === 'string' ? body.cat.trim() : '';
    const image = typeof body.product_image === 'string' ? body.product_image.trim() : '';
    const rawSizes = typeof body.size === 'string' ? body.size.trim() : '';
    const price = Number(body.price);
    const discount = body.discount === '' || body.discount == null ? 0 : Number(body.discount);
    const quantity = Number(body.quantity);

    if (productName.length < 2 || productName.length > 255) {
        throw new HttpError(400, 'Product name must be between 2 and 255 characters.', 'INVALID_PRODUCT_NAME');
    }
    if (category.length < 2 || category.length > 100) {
        throw new HttpError(400, 'Category must be between 2 and 100 characters.', 'INVALID_CATEGORY');
    }
    if (!Number.isFinite(price) || price < 0 || price > 99999999) {
        throw new HttpError(400, 'Price must be a valid non-negative amount.', 'INVALID_PRICE');
    }
    if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
        throw new HttpError(400, 'Discount must be between 0 and 100.', 'INVALID_DISCOUNT');
    }
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > 2147483647) {
        throw new HttpError(400, 'Stock quantity must be a non-negative whole number.', 'INVALID_QUANTITY');
    }
    const allowedSizes = new Set(['Small', 'Medium', 'Large']);
    const sizes = rawSizes ? rawSizes.split(',').map((size) => size.trim()) : [];
    if (sizes.length > 3 || sizes.some((size) => !allowedSizes.has(size)) ||
        new Set(sizes).size !== sizes.length) {
        throw new HttpError(400, 'Choose each available size from Small, Medium, and Large.', 'INVALID_SIZE');
    }
    if (image.length > 255 || image !== path.basename(image) ||
        !/^[a-z0-9][a-z0-9_-]*\.(png|jpe?g|webp|gif)$/i.test(image)) {
        throw new HttpError(400, 'Image must be a raster image filename already available in the images folder.', 'INVALID_IMAGE');
    }

    return {
        product_image: image,
        cat: category,
        product_name: productName,
        price: price.toFixed(2),
        discount: discount.toFixed(2),
        size: sizes.length ? sizes.join(', ') : null,
        quantity,
    };
}

function normalizeCustomer(customer) {
    if (!customer || typeof customer !== 'object') {
        throw new HttpError(400, 'Enter your shipping details.', 'INVALID_CUSTOMER');
    }
    const fields = {
        name: ['name', 2, 120],
        email: ['email', 5, 254],
        phone: ['phone', 5, 40],
        address: ['address', 5, 255],
        city: ['city', 2, 120],
        country: ['country', 2, 120],
    };
    const result = {};
    for (const [key, [label, min, max]] of Object.entries(fields)) {
        const value = typeof customer[key] === 'string' ? customer[key].trim() : '';
        if (value.length < min || value.length > max) {
            throw new HttpError(400, `Enter a valid ${label} (${min}–${max} characters).`, 'INVALID_CUSTOMER');
        }
        result[key] = value;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) {
        throw new HttpError(400, 'Enter a valid email address for shipping.', 'INVALID_CUSTOMER');
    }
    const deliveryMethod = typeof customer.deliveryMethod === 'string'
        ? customer.deliveryMethod.trim().toLowerCase()
        : '';
    if (!['delivery', 'pickup'].includes(deliveryMethod)) {
        throw new HttpError(400, 'Choose delivery or pickup at the store.', 'INVALID_DELIVERY_METHOD');
    }
    result.deliveryMethod = deliveryMethod;
    return result;
}

module.exports = { createApp, normalizeCustomer, normalizeProduct };
