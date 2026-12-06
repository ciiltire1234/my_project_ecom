import API from './api';

export function unitPrice(product) {
    const price = Number(product.price) * (1 - (Number(product.discount) || 0) / 100);
    return Math.round(price * 100) / 100;
}

export function formatMoney(value) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
}

export function productSizes(product) {
    return typeof product.size === 'string'
        ? product.size.split(',').map((size) => size.trim()).filter(Boolean)
        : [];
}

export function mediaUrl(filename) {
    const serverUrl = API.defaults.baseURL.replace(/\/api\/?$/, '');
    return `${serverUrl}/media/${encodeURIComponent(filename)}`;
}
