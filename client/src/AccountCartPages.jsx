import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { formatMoney, mediaUrl, productSizes, unitPrice } from './store-utils';
import { useStore } from './store-context';

export function AccountPage() {
    const { user, login, register } = useStore();
    const navigate = useNavigate();
    const [mode, setMode] = useState('login');
    const [form, setForm] = useState({ name: '', username: '', email: '', password: '' });
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);

    if (user?.isAdmin) return <Navigate to="/admin" replace />;
    if (user) return <Navigate to="/" replace />;

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setMessage('');
        try {
            const signedInUser = mode === 'register'
                ? await register(form.name, form.username, form.email, form.password)
                : await login(form.username, form.password);
            navigate(signedInUser.isAdmin ? '/admin' : '/cart', { replace: true });
        } catch (error) {
            setMessage(error.response?.data?.message || 'Account request failed. Please try again.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="page-content auth-page">
            <section className="form-panel">
                <p className="eyebrow">Customer account</p>
                <h1>{mode === 'register' ? 'Create your account' : 'Sign in'}</h1>
                <form className="stack-form" onSubmit={submit}>
                    {mode === 'register' && (
                        <label>Name
                            <input required minLength="2" maxLength="120" autoComplete="name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
                        </label>
                    )}
                    <label>Username
                        <input required minLength="3" maxLength="80" autoComplete="username" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} />
                    </label>
                    {mode === 'register' && (
                        <label>Email
                            <input required type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
                        </label>
                    )}
                    <label>Password
                        <input required type="password" minLength={mode === 'register' ? 12 : 1} maxLength="72" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
                    </label>
                    {message && <p className="form-message error" role="alert">{message}</p>}
                    <button className="button button-primary full-width" disabled={busy}>
                        {busy ? 'Please wait…' : mode === 'register' ? 'Create Account' : 'Sign In'}
                    </button>
                </form>
                <button className="text-button account-switch" onClick={() => {
                    setMode(mode === 'register' ? 'login' : 'register');
                    setMessage('');
                }}>
                    {mode === 'register' ? 'Already have an account? Sign in' : 'New customer? Create an account'}
                </button>
                <p className="admin-login-hint">
                    Store administrator? <Link to="/admin/login">Use Admin Login</Link>
                </p>
            </section>
        </main>
    );
}

export function CartPage() {
    const {
        cartRows,
        subtotal,
        setCartQuantity,
        removeFromCart,
        changeCartSize,
        user,
        paymentMode,
        paymentModeLoading,
        placeOrder,
    } = useStore();
    const [shipping, setShipping] = useState({
        name: user?.name || '',
        email: user?.email || '',
        phone: '',
        address: '',
        city: '',
        country: '',
    });
    const [deliveryMethod, setDeliveryMethod] = useState('');
    const [confirmPrice, setConfirmPrice] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [order, setOrder] = useState(null);
    const unavailableItem = cartRows.some((item) => !item.product);
    const customer = {
        ...shipping,
        deliveryMethod,
        name: shipping.name || user?.name || '',
        email: shipping.email || user?.email || '',
    };

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setMessage('');
        try {
            const createdOrder = await placeOrder(customer);
            setOrder(createdOrder);
            setConfirmPrice(false);
        } catch (error) {
            setMessage(error.response?.data?.message || 'Could not create your order. Please try again.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="page-content">
            <div className="page-title">
                <p className="eyebrow">Review your selection</p>
                <h1>Your Cart</h1>
            </div>
            {order && (
                <section className="order-confirmation" role="status">
                    <p className="eyebrow">{order.testMode ? 'TEST PURCHASE — NO MONEY CHARGED' : 'Order saved — payment pending'}</p>
                    <h2>{order.customerName}, soo dhowow macmiil.</h2>
                    <p>Lambarka dalabka: <strong>#{order.orderCode}</strong></p>
                    <p><strong>Dalabkaaga waa kan:</strong></p>
                    <p>Telefoonka: {order.customerPhone}</p>
                    <p>Alaabta aad iibsatay:</p>
                    <ul className="receipt-items">
                        {order.items.map((item, index) => (
                            <li key={`${item.productId || item.productName}-${item.size}-${index}`}>
                                {item.productName}{item.size ? ` (${item.size})` : ''} × {item.quantity}
                            </li>
                        ))}
                    </ul>
                    <p>{order.testMode
                        ? 'Xaaladda lacag-bixinta: Tijaabo; lacag dhab ah lagama qaadin.'
                        : 'Xaaladda lacag-bixinta: Weli lama bixin; delivery-ga waxaa la xaqiijin doonaa marka dalabka la ansixiyo.'}
                    </p>
                    <strong>Wadarta dalabka: {formatMoney(order.subtotal)}</strong>
                    <p>Habka aad dooratay: {order.deliveryMethod === 'delivery' ? 'Delivery ayaa laguu soo dirayaa.' : 'Xarunta ayaad ka qaadanaysaa.'}</p>
                </section>
            )}
            {cartRows.length === 0
                ? <section className="empty-state">
                    <h2>Your cart is empty</h2>
                    <p>Explore the collection and add something you like.</p>
                    <Link className="button button-primary" to="/products">Browse Products</Link>
                </section>
                : <div className="cart-layout">
                    <section className="cart-list panel">
                        {cartRows.map((item) => {
                            if (!item.product) {
                                return (
                                    <div className="cart-line" key={`${item.productId}-${item.size}`}>
                                        <div><strong>Unavailable product</strong></div>
                                        <button className="text-button remove-button" onClick={() => removeFromCart(item.productId, item.size)}>Remove</button>
                                    </div>
                                );
                            }
                            const sizes = productSizes(item.product);
                            const totalQuantity = cartRows
                                .filter((cartItem) => cartItem.productId === item.productId)
                                .reduce((total, cartItem) => total + cartItem.quantity, 0);
                            return (
                                <article className="cart-line" key={`${item.productId}-${item.size}`}>
                                    <div className="cart-line-image">
                                        <img src={mediaUrl(item.product.product_image)} alt="" />
                                    </div>
                                    <div className="cart-line-details">
                                        <h2>{item.product.product_name}</h2>
                                        {item.product.discount > 0 &&
                                            <p className="muted small">Discount: {Number(item.product.discount)}%</p>}
                                        {sizes.length > 0 && (
                                            <label className="size-select">
                                                Size
                                                <select value={item.size} onChange={(event) => changeCartSize(item.productId, item.size, event.target.value)}>
                                                    {sizes.map((size) => <option key={size} value={size}>{size}</option>)}
                                                </select>
                                            </label>
                                        )}
                                        <div className="cart-line-controls">
                                            <div className="quantity-control">
                                                <button aria-label="Decrease quantity" onClick={() => setCartQuantity(item.productId, item.size, item.quantity - 1)}>−</button>
                                                <span>{item.quantity}</span>
                                                <button aria-label="Increase quantity" disabled={totalQuantity >= Number(item.product.quantity)} onClick={() => setCartQuantity(item.productId, item.size, item.quantity + 1)}>+</button>
                                            </div>
                                            <button className="text-button remove-button" onClick={() => removeFromCart(item.productId, item.size)}>Remove</button>
                                        </div>
                                    </div>
                                    <strong className="cart-line-price">{formatMoney(unitPrice(item.product) * item.quantity)}</strong>
                                </article>
                            );
                        })}
                    </section>

                    <aside className="panel order-summary">
                        <p className="eyebrow">Purchase summary</p>
                        <h2>Order Total</h2>
                        <div className="summary-row"><span>Subtotal</span><strong>{formatMoney(subtotal)}</strong></div>
                        <div className="summary-row"><span>Shipping</span><span>Free</span></div>
                        <div className="summary-total"><span>Total to confirm</span><strong>{formatMoney(subtotal)}</strong></div>
                        {!user
                            ? <div className="payment-notice">Sign in to continue to checkout. <Link to="/account">Sign in or create an account</Link></div>
                            : <form className="stack-form checkout-form" onSubmit={submit}>
                                <h3>Customer details</h3>
                                <label>Delivery ma kuu soo saarnaa mise xarunta ayaad noogu imaanaysaa?
                                    <select required value={deliveryMethod} onChange={(event) => setDeliveryMethod(event.target.value)}>
                                        <option value="" disabled>Dooro Delivery ama Xarunta</option>
                                        <option value="delivery">Delivery ii soo saar</option>
                                        <option value="pickup">Xarunta ayaan imaanayaa</option>
                                    </select>
                                </label>
                                {[
                                    ['name', 'Full name', 'text', 2, 120],
                                    ['email', 'Email', 'email', 5, 254],
                                    ['phone', 'Phone', 'tel', 5, 40],
                                    ['address', 'Street address', 'text', 5, 255],
                                    ['city', 'City', 'text', 2, 120],
                                    ['country', 'Country', 'text', 2, 120],
                                ].map(([key, label, type, min, max]) => (
                                    <label key={key}>{label}
                                        <input required type={type} minLength={min} maxLength={max} autoComplete={key === 'address' ? 'street-address' : key} value={customer[key]} onChange={(event) => setShipping({ ...shipping, [key]: event.target.value })} />
                                    </label>
                                ))}
                                <div className="payment-notice">
                                    {paymentMode === 'test'
                                        ? 'TEST MODE: confirming this order simulates a successful purchase. No real payment is made.'
                                        : 'Online payments are not connected. This order will remain unpaid and will not reserve stock.'}
                                </div>
                                <label className="confirm-total">
                                    <input type="checkbox" checked={confirmPrice} onChange={(event) => setConfirmPrice(event.target.checked)} />
                                    <span>I confirm the final total of <strong>{formatMoney(subtotal)}</strong>.</span>
                                </label>
                                {message && <p className="form-message error" role="alert">{message}</p>}
                                <button className="button button-primary full-width" disabled={
                                    busy || paymentModeLoading || !confirmPrice || unavailableItem || subtotal <= 0
                                }>
                                    {busy ? 'Processing…' : paymentMode === 'test' ? 'Complete Test Purchase' : 'Save Unpaid Order'}
                                </button>
                                <p className="muted tiny">The server rechecks current prices and stock before saving your order.</p>
                            </form>}
                    </aside>
                </div>}
        </main>
    );
}
