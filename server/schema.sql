CREATE TABLE IF NOT EXISTS ecom_users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(254) NULL,
    username VARCHAR(80) NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_ecom_users_email (email),
    UNIQUE KEY uq_ecom_users_username (username)
);

CREATE TABLE IF NOT EXISTS ecom_admins (
    user_id INT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_ecom_admins_user
        FOREIGN KEY (user_id) REFERENCES ecom_users (id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ecom_orders (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_code CHAR(36) NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    customer_name VARCHAR(120) NOT NULL,
    customer_title VARCHAR(10) NULL DEFAULT NULL,
    customer_email VARCHAR(254) NOT NULL,
    customer_phone VARCHAR(40) NOT NULL,
    shipping_address VARCHAR(255) NOT NULL,
    shipping_city VARCHAR(120) NOT NULL,
    shipping_country VARCHAR(120) NOT NULL,
    subtotal DECIMAL(12, 2) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'awaiting_payment',
    payment_status VARCHAR(32) NOT NULL DEFAULT 'not_configured',
    delivery_method VARCHAR(16) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_ecom_orders_code (order_code),
    KEY idx_ecom_orders_user (user_id),
    CONSTRAINT fk_ecom_orders_user
        FOREIGN KEY (user_id) REFERENCES ecom_users (id)
);

CREATE TABLE IF NOT EXISTS ecom_order_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id BIGINT UNSIGNED NOT NULL,
    product_id INT NOT NULL,
    product_name VARCHAR(255) NOT NULL,
    product_image VARCHAR(255) NOT NULL,
    unit_price DECIMAL(10, 2) NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    size VARCHAR(20) NOT NULL DEFAULT '',
    PRIMARY KEY (id),
    KEY idx_ecom_order_items_order (order_id),
    CONSTRAINT fk_ecom_order_items_order
        FOREIGN KEY (order_id) REFERENCES ecom_orders (id)
        ON DELETE CASCADE
);
