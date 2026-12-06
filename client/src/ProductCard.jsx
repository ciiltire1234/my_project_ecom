import { useState } from 'react';
import { formatMoney, mediaUrl, productSizes, unitPrice } from './store-utils';

function ProductCard({ product, addToCart }) {
    const sizes = productSizes(product);
    const [sizeChoice, setSizeChoice] = useState('');
    const selectedSize = sizes.includes(sizeChoice) ? sizeChoice : sizes[0] || '';
    const [message, setMessage] = useState('');
    const available = Number(product.quantity) > 0;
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
                <p className="product-sizes">
                    Sizes: {sizes.length ? sizes.join(', ') : 'One size'}
                </p>
                {sizes.length > 0 && (
                    <label className="size-select">
                        Choose a size
                        <select value={selectedSize} onChange={(event) => setSizeChoice(event.target.value)}>
                            {sizes.map((size) => <option key={size} value={size}>{size}</option>)}
                        </select>
                    </label>
                )}
                <p className={available ? 'stock-status' : 'stock-status sold-out'}>
                    {available ? `Available · ${product.quantity} in stock` : 'Sold Out'}
                </p>
                <button className="button button-primary full-width" onClick={handleAdd} disabled={!available}>
                    {available ? 'Add to Cart' : 'Sold Out'}
                </button>
                <p className="card-message" role="status">{message}</p>
            </div>
        </article>
    );
}

export default ProductCard;
