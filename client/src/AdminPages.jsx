import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import API from './api';
import { formatMoney, mediaUrl, productSizes } from './store-utils';
import { useStore } from './store-context';

const EMPTY_PRODUCT = {
    product_name: '',
    cat: '',
    price: '',
    discount: '0',
    quantity: '0',
    product_image: '',
};

export function RequireAdmin({ children }) {
    const { user, authLoading } = useStore();
    if (authLoading) return <p className="page-content notice">Checking administrator access…</p>;
    if (!user?.isAdmin) return <Navigate to="/admin/login" replace />;
    return children;
}

export function AdminLoginPage() {
    const { user, authLoading, login } = useStore();
    const navigate = useNavigate();
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!authLoading && user?.isAdmin) navigate('/admin', { replace: true });
    }, [authLoading, user, navigate]);

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setMessage('');
        try {
            const signedInUser = await login(username, password);
            if (!signedInUser.isAdmin) {
                setMessage('This account does not have administrator access.');
                return;
            }
            navigate('/admin', { replace: true });
        } catch (error) {
            setMessage(error.response?.data?.message || 'Admin sign in failed. Check your username and password.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="page-content auth-page">
            <section className="form-panel">
                <p className="eyebrow">Store administration</p>
                <h1>Admin Login</h1>
                <p className="muted">Administrator accounts are provisioned by the store owner. Customer registration cannot grant admin access.</p>
                <form className="stack-form" onSubmit={submit}>
                    <label>Username
                        <input required autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
                    </label>
                    <label>Password
                        <input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
                    </label>
                    {message && <p className="form-message error" role="alert">{message}</p>}
                    <button className="button button-primary full-width" disabled={busy || authLoading}>
                        {busy ? 'Signing in…' : 'Admin Login'}
                    </button>
                </form>
            </section>
        </main>
    );
}

export function AdminDashboardPage() {
    const { user } = useStore();
    const [stats, setStats] = useState(null);
    const [error, setError] = useState('');
    const [orders, setOrders] = useState([]);
    const [ordersError, setOrdersError] = useState('');
    const [ordersLoading, setOrdersLoading] = useState(true);

    useEffect(() => {
        API.get('/admin/dashboard')
            .then(({ data }) => setStats(data))
            .catch((requestError) => {
                console.error('Unable to load admin dashboard:', requestError);
                setError(requestError.response?.data?.message || 'Could not load dashboard statistics.');
            });
    }, []);

    const refreshOrders = useCallback(async () => {
        setOrdersLoading(true);
        setOrdersError('');
        try {
            const { data } = await API.get('/admin/orders');
            setOrders(data.orders);
        } catch (requestError) {
            console.error('Unable to load customer orders:', requestError);
            setOrdersError(requestError.response?.data?.message || 'Could not load customer orders.');
        } finally {
            setOrdersLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        API.get('/admin/orders')
            .then(({ data }) => {
                if (active) setOrders(data.orders);
            })
            .catch((requestError) => {
                console.error('Unable to load customer orders:', requestError);
                if (active) {
                    setOrdersError(requestError.response?.data?.message || 'Could not load customer orders.');
                }
            })
            .finally(() => {
                if (active) setOrdersLoading(false);
            });
        return () => {
            active = false;
        };
    }, []);

    return (
        <main className="page-content">
            <div className="page-title admin-title">
                <div>
                    <p className="eyebrow">Store administration</p>
                    <h1>Welcome, {user.name}</h1>
                </div>
                <div className="admin-shortcuts">
                    <Link className="button button-primary" to="/admin/products/new">Add Product</Link>
                    <Link className="button button-secondary" to="/admin/products">Manage Products</Link>
                </div>
            </div>
            {error && <p className="notice error">{error}</p>}
            {!stats && !error && <p className="notice">Loading dashboard…</p>}
            {stats && (
                <div className="dashboard-stats">
                    <article><span>Total products</span><strong>{Number(stats.totalProducts)}</strong></article>
                    <article><span>Total available stock</span><strong>{Number(stats.totalStock)}</strong></article>
                    <article><span>Sold-out products</span><strong>{Number(stats.soldOutProducts)}</strong></article>
                </div>
            )}
            <section className="panel dashboard-panel">
                <p className="eyebrow">Inventory</p>
                <h2>Manage your store</h2>
                <p className="muted">Review the catalog, update prices and stock, and add new products.</p>
                <Link className="text-button" to="/admin/products">Open product inventory →</Link>
            </section>
            <section className="orders-panel">
                <div className="page-title">
                    <div>
                        <p className="eyebrow">Customer purchases</p>
                        <h2>Recent Orders</h2>
                    </div>
                    <button className="button button-secondary" disabled={ordersLoading} onClick={refreshOrders}>
                        {ordersLoading ? 'Refreshing…' : 'Refresh orders'}
                    </button>
                </div>
                {ordersError && <p className="notice error">{ordersError}</p>}
                {ordersLoading && orders.length === 0 && <p className="notice">Loading customer orders…</p>}
                {!ordersLoading && !ordersError && orders.length === 0 && <p className="empty-state">No customer orders yet.</p>}
                {orders.length > 0 && (
                    <div className="table-wrap">
                        <table className="product-table orders-table">
                            <thead>
                                <tr>
                                    <th>Order</th>
                                    <th>Customer</th>
                                    <th>Phone</th>
                                    <th>Items</th>
                                    <th>Total</th>
                                    <th>Delivery</th>
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {orders.map((order) => (
                                    <tr key={order.id}>
                                        <td>
                                            <strong className="order-code">{order.orderCode}</strong>
                                            <div className="muted small">{new Date(order.createdAt).toLocaleString()}</div>
                                        </td>
                                        <td>{order.customerName}</td>
                                        <td>{order.customerPhone}</td>
                                        <td>
                                            <ul className="admin-order-items">
                                                {order.items.map((item, index) => (
                                                    <li key={`${item.productName}-${item.size}-${index}`}>
                                                        {item.productName}{item.size ? ` (${item.size})` : ''} × {item.quantity}
                                                    </li>
                                                ))}
                                            </ul>
                                        </td>
                                        <td>{formatMoney(Number(order.subtotal))}</td>
                                        <td>{order.deliveryMethod === 'delivery'
                                            ? 'Delivery requested'
                                            : order.deliveryMethod === 'pickup'
                                                ? 'Customer pickup'
                                                : 'Not selected'}
                                        </td>
                                        <td>
                                            {order.status}
                                            <div className="muted small">{order.paymentStatus}</div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </main>
    );
}

export function ManageProductsPage() {
    const { products, productsError, refreshProducts } = useStore();
    const [message, setMessage] = useState('');
    const [deletingId, setDeletingId] = useState(null);

    async function deleteProduct(product) {
        if (!window.confirm(`Delete "${product.product_name}"? This cannot be undone.`)) return;
        setDeletingId(product.id);
        setMessage('');
        try {
            await API.delete(`/products/${product.id}`);
            await refreshProducts();
            setMessage(`Deleted ${product.product_name}.`);
        } catch (error) {
            setMessage(error.response?.data?.message || 'Could not delete product.');
        } finally {
            setDeletingId(null);
        }
    }

    return (
        <main className="page-content">
            <div className="page-title admin-title">
                <div>
                    <p className="eyebrow">Store administration</p>
                    <h1>Manage Products</h1>
                </div>
                <Link className="button button-primary" to="/admin/products/new">Add Product</Link>
            </div>
            {productsError && <p className="notice error">{productsError}</p>}
            {message && <p className="form-message" role="status">{message}</p>}
            <div className="table-wrap">
                <table className="product-table">
                    <thead>
                        <tr>
                            <th>Product</th>
                            <th>Category</th>
                            <th>Price</th>
                            <th>Discount</th>
                            <th>Sizes</th>
                            <th>Quantity</th>
                            <th>Availability</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {products.map((product) => (
                            <tr key={product.id}>
                                <td className="table-product">
                                    <img src={mediaUrl(product.product_image)} alt="" />
                                    <span>{product.product_name}</span>
                                </td>
                                <td>{product.cat}</td>
                                <td>{formatMoney(Number(product.price))}</td>
                                <td>{Number(product.discount) || 0}%</td>
                                <td>{product.size || 'One size'}</td>
                                <td>{product.quantity}</td>
                                <td>{Number(product.quantity) > 0 ? 'Available' : 'Sold Out'}</td>
                                <td>
                                    <div className="table-actions">
                                        <Link className="text-button" to={`/admin/products/${product.id}/edit`}>Edit</Link>
                                        <button className="text-button remove-button" disabled={deletingId === product.id} onClick={() => deleteProduct(product)}>
                                            {deletingId === product.id ? 'Deleting…' : 'Delete'}
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {!products.length && !productsError && <p className="empty-state">There are no products yet.</p>}
            </div>
        </main>
    );
}

export function ProductFormPage() {
    const { id } = useParams();
    const { products, productsLoading } = useStore();
    const existing = products.find((product) => String(product.id) === id);

    if (id && productsLoading) {
        return <main className="page-content"><p className="notice">Loading product…</p></main>;
    }
    if (id && !existing) {
        return (
            <main className="page-content">
                <p className="notice">The product could not be found in the current catalog.</p>
                <Link className="button button-secondary" to="/admin/products">Back to products</Link>
            </main>
        );
    }

    return <ProductEditor key={id || 'new'} id={id} initialProduct={existing} />;
}

function ProductEditor({ id, initialProduct }) {
    const navigate = useNavigate();
    const { refreshProducts } = useStore();
    const [form, setForm] = useState(() => initialProduct ? {
        product_name: initialProduct.product_name,
        cat: initialProduct.cat,
        price: String(initialProduct.price),
        discount: String(initialProduct.discount ?? 0),
        quantity: String(initialProduct.quantity ?? 0),
        product_image: initialProduct.product_image,
    } : EMPTY_PRODUCT);
    const [size, setSize] = useState(() => {
        const existingSizes = initialProduct ? productSizes(initialProduct) : [];
        return existingSizes.length ? existingSizes[0] : '';
    });
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const [imageFile, setImageFile] = useState(null);
    const [imagePreview, setImagePreview] = useState(() =>
        initialProduct ? mediaUrl(initialProduct.product_image) : '',
    );

    useEffect(() => {
        if (imagePreview.startsWith('blob:')) {
            return () => URL.revokeObjectURL(imagePreview);
        }
        return undefined;
    }, [imagePreview]);

    function selectImage(event) {
        const file = event.target.files?.[0] || null;
        setImageFile(file);
        setImagePreview(file
            ? URL.createObjectURL(file)
            : initialProduct ? mediaUrl(initialProduct.product_image) : '');
    }

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setMessage('');
        try {
            let imageFilename = form.product_image;
            if (imageFile) {
                const upload = new FormData();
                upload.append('image', imageFile);
                const { data } = await API.post('/admin/product-images', upload);
                imageFilename = data.filename;
            }
            const product = { ...form, product_image: imageFilename, size };
            if (id) await API.put(`/products/${id}`, product);
            else await API.post('/products', product);
            await refreshProducts();
            navigate('/admin/products', { replace: true });
        } catch (error) {
            setMessage(error.response?.data?.message || 'Could not save product.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="page-content">
            <div className="page-title">
                <p className="eyebrow">Store administration</p>
                <h1>{id ? 'Update Product' : 'Add Product'}</h1>
            </div>
            <section className="panel admin-form-panel">
                <p className="muted">Choose an image from your device. PNG, JPG, GIF, or WebP files up to 5 MB are supported.</p>
                <form className="admin-product-form" onSubmit={submit}>
                    <label>Product name
                        <input required minLength="2" maxLength="255" value={form.product_name} onChange={(event) => setForm({ ...form, product_name: event.target.value })} />
                    </label>
                    <label>Category
                        <input required minLength="2" maxLength="100" value={form.cat} onChange={(event) => setForm({ ...form, cat: event.target.value })} />
                    </label>
                    <label>Product image
                        <input
                            required={!id}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            onChange={selectImage}
                        />
                    </label>
                    {imagePreview && (
                        <div className="product-image-preview">
                            <img src={imagePreview} alt="Product preview" />
                            <span>{imageFile ? imageFile.name : form.product_image}</span>
                        </div>
                    )}
                    <label>Price
                        <input required type="number" min="0" max="99999999" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} />
                    </label>
                    <label>Discount (%)
                        <input required type="number" min="0" max="100" step="0.01" value={form.discount} onChange={(event) => setForm({ ...form, discount: event.target.value })} />
                    </label>
                    <label>Available quantity
                        <input required type="number" min="0" max="2147483647" step="1" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} />
                    </label>
                    <fieldset className="size-options">
                        <legend>Size (choose one)</legend>
                        {['Small', 'Medium', 'Large', 'One size'].map((option) => (
                            <label key={option}>
                                <input
                                    type="radio"
                                    name="product-size"
                                    value={option === 'One size' ? '' : option}
                                    checked={size === (option === 'One size' ? '' : option)}
                                    onChange={() => setSize(option === 'One size' ? '' : option)}
                                />
                                {option}
                            </label>
                        ))}
                    </fieldset>
                    {message && <p className="form-message error" role="alert">{message}</p>}
                    <div className="admin-form-actions">
                        <button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : id ? 'Save Changes' : 'Add Product'}</button>
                        <Link className="button button-secondary" to="/admin/products">Cancel</Link>
                    </div>
                </form>
            </section>
        </main>
    );
}
