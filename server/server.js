
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { createApp } = require('./app');
const { createAuthService } = require('./auth');
const { createOrderService } = require('./orders');

async function initializeSchema(db) {
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    const statements = schema.split(';').map((statement) => statement.trim()).filter(Boolean);
    for (const statement of statements) {
        await db.query(statement);
    }
    const [usernameColumn] = await db.query("SHOW COLUMNS FROM ecom_users LIKE 'username'");
    if (usernameColumn.length === 0) {
        await db.query('ALTER TABLE ecom_users ADD COLUMN username VARCHAR(80) NULL UNIQUE AFTER email');
    }
    const [emailColumn] = await db.query("SHOW COLUMNS FROM ecom_users LIKE 'email'");
    if (emailColumn[0] && emailColumn[0].Null === 'NO') {
        await db.query('ALTER TABLE ecom_users MODIFY COLUMN email VARCHAR(254) NULL');
    }
    const [customerTitleColumn] = await db.query("SHOW COLUMNS FROM ecom_orders LIKE 'customer_title'");
    if (customerTitleColumn.length === 0) {
        await db.query('ALTER TABLE ecom_orders ADD COLUMN customer_title VARCHAR(10) NULL DEFAULT NULL AFTER customer_name');
    } else if (customerTitleColumn[0].Null === 'NO') {
        await db.query('ALTER TABLE ecom_orders MODIFY COLUMN customer_title VARCHAR(10) NULL DEFAULT NULL');
    }
    const [deliveryMethodColumn] = await db.query("SHOW COLUMNS FROM ecom_orders LIKE 'delivery_method'");
    if (deliveryMethodColumn.length === 0) {
        await db.query('ALTER TABLE ecom_orders ADD COLUMN delivery_method VARCHAR(16) NULL AFTER payment_status');
    }
    const [sizeColumn] = await db.query("SHOW COLUMNS FROM ecom_order_items LIKE 'size'");
    if (sizeColumn.length === 0) {
        await db.query("ALTER TABLE ecom_order_items ADD COLUMN size VARCHAR(20) NOT NULL DEFAULT ''");
    }
}

async function startServer() {
    if (!Object.prototype.hasOwnProperty.call(process.env, 'DB_PASSWORD')) {
        throw new Error('Set DB_PASSWORD in server/.env. Use an empty value only for a local database configured without a password.');
    }

    const secret = process.env.JWT_SECRET;
    const db = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME || 'electro_ecom',
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
    });

    await db.query('SELECT 1');
    await initializeSchema(db);
    const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
    const app = createApp({
        db,
        authService: createAuthService(db, secret),

        orderService: createOrderService(db, { paymentMode: process.env.PAYMENT_MODE || 'pending' }),
        allowedOrigins,
    });

    const port = Number(process.env.PORT || 5000);
    const server = app.listen(port, () => {
        console.log(`Server running at http://localhost:${port}`);
        console.log(`Allowed client origins: ${allowedOrigins.join(', ')}`);
    });

    const shutdown = () => {
        server.close(async () => {
            await db.end();
            process.exit(0);
        });
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

if (require.main === module) {
    startServer().catch((error) => {
        console.error('Server startup failed:', error.message);
        process.exitCode = 1;
    });
}

module.exports = { initializeSchema, startServer };
