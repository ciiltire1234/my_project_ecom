import { Link, useSearchParams } from 'react-router-dom';
import ProductCard from './ProductCard';
import { contactInfo } from './contactInfo';
import { mediaUrl, unitPrice } from './store-utils';
import { useStore } from './store-context';

function getPriceGroup(products, group) {
    if (!['highest', 'middle', 'lowest'].includes(group)) return products;

    const ascending = [...products].sort((a, b) => unitPrice(a) - unitPrice(b));
    if (group === 'lowest') return ascending.slice(0, 3);
    if (group === 'highest') return ascending.reverse().slice(0, 3);

    const start = Math.max(0, Math.floor((ascending.length - 3) / 2));
    return ascending.slice(start, start + 3);
}

function ProductGrid({ products }) {
    const { addToCart } = useStore();
    return (
        <div className="product-grid">
            {products.map((product) => (
                <ProductCard key={product.id} product={product} addToCart={addToCart} />
            ))}
        </div>
    );
}

export function HomePage() {
    const { featuredProducts, productsError, productsLoading } = useStore();
    return (
        <>
            <section className="hero">
                <video className="hero-video" autoPlay muted loop playsInline poster={mediaUrl('banner.jpg')}>
                    <source src={mediaUrl('hero.mp4')} type="video/mp4" />
                </video>
                <div className="hero-overlay" />
                <div className="hero-copy">
                    <p className="eyebrow">Your World. Your Technology.</p>
                    <h1>Everything You Need, All in One Place.</h1>
                    <p>Shop the latest gadgets, electronics, and accessories with quality you can trust and technology you will love.</p>
                    <div className="hero-actions">
                        <Link className="button button-light" to="/products">Shop Products</Link>
                        <Link className="button button-outline" to="/about">Our Story</Link>
                    </div>
                </div>
            </section>

            <section className="page-section featured-section">
                <div className="section-heading">
                    <div>
                        <p className="eyebrow">Picked for you</p>
                        <h2>Featured Products</h2>
                    </div>
                    <Link className="button button-secondary" to="/products">Explore More</Link>
                </div>
                {productsLoading
                    ? <p className="notice">Loading products…</p>
                    : productsError
                    ? <p className="notice error">{productsError}</p>
                    : featuredProducts.length
                        ? <ProductGrid products={featuredProducts} />
                        : <p className="notice">No products are available right now.</p>}
            </section>
        </>
    );
}

export function ProductsPage() {
    const { products, productsError, productsLoading } = useStore();
    const [searchParams] = useSearchParams();
    const priceGroup = searchParams.get('price');
    const visibleProducts = getPriceGroup(products, priceGroup);
    const heading = {
        highest: '3 Highest-Priced Products',
        middle: '3 Mid-Priced Products',
        lowest: '3 Lowest-Priced Products',
    }[priceGroup] || 'All Products';

    return (
        <main className="page-content">
            <section className="products-banner" style={{ backgroundImage: `linear-gradient(90deg, rgb(15 39 27 / 82%), rgb(15 39 27 / 15%)), url("${mediaUrl('banner.jpg')}")` }}>
                <p className="eyebrow">Explore the collection</p>
                <h1>Products for your everyday.</h1>
                <p>Browse the complete collection, with live availability from our store.</p>
            </section>
            <section className="page-section">
                <div className="section-heading">
                    <div>
                        <p className="eyebrow">The full collection</p>
                        <h2>{heading}</h2>
                    </div>
                    <span>{visibleProducts.length} products</span>
                </div>
                {productsLoading
                    ? <p className="notice">Loading products…</p>
                    : productsError
                    ? <p className="notice error">{productsError}</p>
                    : visibleProducts.length
                        ? <ProductGrid products={visibleProducts} />
                        : <p className="notice">No products are available right now.</p>}
            </section>
        </main>
    );
}

export function AboutPage() {
    return (
        <main className="page-content info-page">
            <p className="eyebrow">About Electro_Ecom</p>
            <h1>Technology for everyday life.</h1>
            <p>Electro_Ecom brings together useful electronics and accessories in one easy-to-browse store. Product availability and prices are checked against our store database.</p>
            <Link className="button button-primary" to="/products">Explore Products</Link>
        </main>
    );
}

export function ContactPage() {
    const whatsappUrl = `https://wa.me/${contactInfo.whatsapp.replace(/\D/g, '')}`;
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactInfo.email);
    return (
        <main className="page-content info-page">
            <p className="eyebrow">We’re here to help</p>
            <h1>Contact Us</h1>
            <p>Contact the store about product questions or an order.</p>
            <div className="contact-cards">
                <a className="contact-card" href={whatsappUrl} target="_blank" rel="noreferrer">
                    <span>WhatsApp</span>
                    <strong>{contactInfo.whatsapp}</strong>
                </a>
                <div className="contact-card">
                    <span>Gmail</span>
                    {validEmail
                        ? <a href={`mailto:${contactInfo.email}`}><strong>{contactInfo.email}</strong></a>
                        : <strong>{contactInfo.email}</strong>}
                    {!validEmail && <small>Update the address in client/src/contactInfo.js to enable email links.</small>}
                </div>
            </div>
        </main>
    );
}

export function NotFoundPage() {
    return (
        <main className="page-content info-page">
            <p className="eyebrow">Page not found</p>
            <h1>We couldn’t find that page.</h1>
            <Link className="button button-primary" to="/">Return Home</Link>
        </main>
    );
}

