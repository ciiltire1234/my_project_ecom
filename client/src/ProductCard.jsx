import { useState } from 'react';
import { formatMoney, mediaUrl, productSizes, unitPrice } from './store-utils';

function ProductCard({ product, addToCart }) {
    const sizes = productSizes(product);
    const [message, setMessage] = useState('');
    const available = Number(product.quantity) > 0;
    const selectedSize = sizes[0] || '';
    const canOrder = available && Boolean(selectedSize);
    const discounted = Number(product.discount) > 0;

    function handleAdd() {
        const added = addToCart(product, selectedSize);
        setMessage(added ? 'Added to cart.' : 'No more stock is available.');
    }

    return (
        <article className="product-card">
            <div className="product-card-image">
                <img
                    src={mediaUrl(product.product_image)}
                    alt={product.product_name}
                    loading="lazy"
                    onError={(event) => { event.currentTarget.hidden = true; }}
                />
                {discounted && <span className="discount-badge">{Number(product.discount)}% off</span>}
            </div>
            <div className="product-card-content">
                <p className="product-category">{product.cat}</p>
                <h3>{product.product_name}</h3>
                <div className="product-price">
                    <strong>{formatMoney(unitPrice(product))}</strong>
                    {discounted && <del>{formatMoney(Number(product.price))}</del>}
                </div>
                <p className="product-sizes">{sizes.length ? `Sizes: ${selectedSize}` : 'Size not set'}</p>
                <p className={canOrder ? 'stock-status' : 'stock-status sold-out'}>
                    {!available ? 'Sold Out' : canOrder ? `Available · ${product.quantity} in stock` : 'Size not set'}
                </p>
                <button className="button button-primary full-width" onClick={handleAdd} disabled={!canOrder}>
                    {!available ? 'Sold Out' : canOrder ? 'Add to Cart' : 'Unavailable'}
                </button>
                <p className="card-message" role="status">{message}</p>
            </div>
        </article>
    );
}

export default ProductCard;
