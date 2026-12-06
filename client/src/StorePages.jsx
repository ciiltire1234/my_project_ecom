import { Link } from 'react-router-dom';
import ProductCard from './ProductCard';
import { contactInfo } from './contactInfo';
import { mediaUrl } from './store-utils';
import { useStore } from './store-context';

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
                    <p className="eyebrow">Technology for every day</p>
                    <h1>Find the tech that moves you.</h1>
                    <p>Discover dependable electronics and everyday essentials, all in one place.</p>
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
                        <h2>All Products</h2>
                    </div>
                    <span>{products.length} products</span>
                </div>
                {productsLoading
                    ? <p className="notice">Loading products…</p>
                    : productsError
                    ? <p className="notice error">{productsError}</p>
                    : products.length
                        ? <ProductGrid products={products} />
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

