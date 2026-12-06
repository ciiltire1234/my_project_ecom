import { useEffect, useMemo, useState } from 'react';
import API from './api';
import { StoreContext } from './store-context';
import { unitPrice } from './store-utils';

const CART_KEY = 'electro-cart';
const TOKEN_KEY = 'ecom_token';

function getProductLists() {
    return Promise.all([
        API.get('/products'),
        API.get('/products?limit=6'),
    ]);
}

function readCart() {
    try {
        const cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
        if (!Array.isArray(cart)) return [];
        return cart.filter((item) =>
            Number.isSafeInteger(item.productId) &&
            item.productId > 0 &&
            Number.isSafeInteger(item.quantity) &&
            item.quantity > 0,
        ).map((item) => ({
            ...item,
            size: typeof item.size === 'string' ? item.size : '',
        }));
    } catch {
        return [];
    }
}

export function StoreProvider({ children }) {
    const [products, setProducts] = useState([]);
    const [productsLoading, setProductsLoading] = useState(true);
    const [featuredProducts, setFeaturedProducts] = useState([]);
    const [productsError, setProductsError] = useState('');
    const [cart, setCart] = useState(readCart);
    const [user, setUser] = useState(null);
    const [authLoading, setAuthLoading] = useState(() => Boolean(sessionStorage.getItem(TOKEN_KEY)));
    const [paymentMode, setPaymentMode] = useState('pending');
    const [paymentModeLoading, setPaymentModeLoading] = useState(true);

    async function refreshProducts() {
        try {
            const [allResponse, featuredResponse] = await getProductLists();
            setProducts(allResponse.data);
            setFeaturedProducts(featuredResponse.data);
            setProductsError('');
        } catch (error) {
            console.error('Unable to load products:', error);
            setProductsError('Products could not be loaded. Check that the server is running.');
            return false;
        } finally {
            setProductsLoading(false);
        }
    }

    useEffect(() => {
        getProductLists()
            .then(([allResponse, featuredResponse]) => {
                setProducts(allResponse.data);
                setFeaturedProducts(featuredResponse.data);
                setProductsError('');
            })
            .catch((error) => {
                console.error('Unable to load products:', error);
                setProductsError('Products could not be loaded. Check that the server is running.');
            })
            .finally(() => setProductsLoading(false));
        API.get('/config')
            .then(({ data }) => setPaymentMode(data.paymentMode))
            .catch((error) => console.error('Unable to load checkout mode:', error))
            .finally(() => setPaymentModeLoading(false));
    }, []);

    useEffect(() => {
        localStorage.setItem(CART_KEY, JSON.stringify(cart));
    }, [cart]);

    useEffect(() => {
        if (!sessionStorage.getItem(TOKEN_KEY)) {
            return;
        }
        API.get('/auth/me')
            .then(({ data }) => setUser(data.user))
            .catch((error) => {
                console.error('Unable to restore the account session:', error);
                sessionStorage.removeItem(TOKEN_KEY);
                setUser(null);
            })
            .finally(() => setAuthLoading(false));
    }, []);

    const cartRows = useMemo(() => cart.map((item) => ({
        ...item,
        product: products.find((product) => Number(product.id) === item.productId),
    })), [cart, products]);
    const subtotal = cartRows.reduce((total, item) =>
        item.product ? total + unitPrice(item.product) * item.quantity : total, 0,
    );
    const itemCount = cart.reduce((total, item) => total + item.quantity, 0);

    async function login(username, password) {
        const { data } = await API.post('/auth/login', { username, password });
        sessionStorage.setItem(TOKEN_KEY, data.token);
        setUser(data.user);
        return data.user;
    }

    async function register(name, username, email, password) {
        const { data } = await API.post('/auth/register', { name, username, email, password });
        sessionStorage.setItem(TOKEN_KEY, data.token);
        setUser(data.user);
        return data.user;
    }

    function logout() {
        sessionStorage.removeItem(TOKEN_KEY);
        setUser(null);
    }

    function addToCart(product, size = '') {
        const existingQuantity = cart
            .filter((item) => item.productId === Number(product.id))
            .reduce((total, item) => total + item.quantity, 0);
        if (existingQuantity >= Number(product.quantity)) return false;

        setCart((current) => {
            const existing = current.find((item) =>
                item.productId === Number(product.id) && item.size === size,
            );
            if (existing) {
                return current.map((item) =>
                    item.productId === Number(product.id) && item.size === size
                        ? { ...item, quantity: item.quantity + 1 }
                        : item,
                );
            }
            return [...current, { productId: Number(product.id), size, quantity: 1 }];
        });
        return true;
    }

    function setCartQuantity(productId, size, requestedQuantity) {
        const product = products.find((item) => Number(item.id) === productId);
        if (!product || !Number.isSafeInteger(Number(requestedQuantity))) return;
        setCart((current) => {
            const otherSizesQuantity = current
                .filter((item) => item.productId === productId && item.size !== size)
                .reduce((total, item) => total + item.quantity, 0);
            const maxQuantity = Math.max(0, Number(product.quantity) - otherSizesQuantity);
            const quantity = Math.min(maxQuantity, Math.max(0, Number(requestedQuantity)));
            const exists = current.some((item) => item.productId === productId && item.size === size);
            if (!quantity) {
                return current.filter((item) => !(item.productId === productId && item.size === size));
            }
            if (exists) {
                return current.map((item) =>
                    item.productId === productId && item.size === size
                        ? { ...item, quantity }
                        : item,
                );
            }
            return [...current, { productId, size, quantity }];
        });
    }

    function removeFromCart(productId, size) {
        setCart((current) => current.filter((item) =>
            !(item.productId === productId && item.size === size),
        ));
    }

    function changeCartSize(productId, currentSize, newSize) {
        if (currentSize === newSize) return;
        setCart((current) => {
            const selected = current.find((item) =>
                item.productId === productId && item.size === currentSize,
            );
            if (!selected) return current;
            const remainder = current.filter((item) =>
                !(item.productId === productId && item.size === currentSize),
            );
            const target = remainder.find((item) =>
                item.productId === productId && item.size === newSize,
            );
            if (target) {
                return remainder.map((item) =>
                    item.productId === productId && item.size === newSize
                        ? { ...item, quantity: item.quantity + selected.quantity }
                        : item,
                );
            }
            return [...remainder, { ...selected, size: newSize }];
        });
    }

    async function placeOrder(customer) {
        const expectedTotal = Math.round(subtotal * 100) / 100;
        const { data } = await API.post('/orders', {
            items: cart.map(({ productId, size, quantity }) => ({ productId, size, quantity })),
            customer,
            expectedTotal,
        });
        setCart([]);
        await refreshProducts();
        return data.order;
    }

    const value = {
        products,
        productsLoading,
        featuredProducts,
        productsError,
        refreshProducts,
        cartRows,
        subtotal,
        itemCount,
        addToCart,
        setCartQuantity,
        removeFromCart,
        changeCartSize,
        user,
        authLoading,
        login,
        register,
        logout,
        paymentMode,
        paymentModeLoading,
        placeOrder,
    };

    return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
