import { useState } from 'react';
import { BrowserRouter, Link, NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import {
    AdminDashboardPage,
    AdminLoginPage,
    ManageProductsPage,
    ProductFormPage,
    RequireAdmin,
} from './AdminPages';
import { AccountPage, CartPage } from './AccountCartPages';
import {
    AboutPage,
    ContactPage,
    HomePage,
    NotFoundPage,
    ProductsPage,
} from './StorePages';
import { customNavLinks } from './navigation';
import { StoreProvider } from './StoreContext';
import { useStore } from './store-context';
import { mediaUrl } from './store-utils';
import './App.css';

function Navigation() {
    const { user, authLoading, logout, itemCount } = useStore();
    const [menuOpen, setMenuOpen] = useState(false);

    function closeMenu() {
        setMenuOpen(false);
    }

    function handleLogout() {
        logout();
        closeMenu();
    }

    return (
        <header className="site-header">
            <Link className="brand" to="/" onClick={closeMenu}>
                <img className="brand-logo" src={mediaUrl('logo.png')} alt="" />
                <span>Electro_Ecom</span>
            </Link>
            <button
                className="mobile-menu-button"
                aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(!menuOpen)}
            >
                <span />
                <span />
                <span />
            </button>
            <nav className={`main-navigation${menuOpen ? ' is-open' : ''}`} aria-label="Main navigation">
                <NavLink to="/" end onClick={closeMenu}>Home</NavLink>
                <NavLink to="/products" onClick={closeMenu}>Products</NavLink>
                <NavLink to="/about" onClick={closeMenu}>About Us</NavLink>
                <NavLink to="/contact" onClick={closeMenu}>Contact</NavLink>
                {customNavLinks.map((link) => (
                    <NavLink key={link.label} to={link.href} onClick={closeMenu}>{link.label}</NavLink>
                ))}
                {user?.isAdmin && (
                    <>
                        <NavLink to="/admin/products/new" onClick={closeMenu}>Add Product</NavLink>
                        <NavLink to="/admin/products" onClick={closeMenu}>Manage Products</NavLink>
                        <NavLink to="/admin" onClick={closeMenu}>Dashboard</NavLink>
                        <button className="nav-action" onClick={handleLogout}>Admin Logout</button>
                    </>
                )}
                {!authLoading && !user?.isAdmin && (
                    <NavLink to="/admin/login" onClick={closeMenu}>Admin Login</NavLink>
                )}
                <NavLink className="nav-cart" to="/cart" onClick={closeMenu}>Cart <span>{itemCount}</span></NavLink>
            </nav>
            <div className="header-account">
                {authLoading
                    ? <span>Checking account…</span>
                    : user
                        ? <><span>Hi, {user.name}</span>{!user.isAdmin && <button className="text-button" onClick={handleLogout}>Sign out</button>}</>
                        : <Link to="/account">Sign in</Link>}
            </div>
        </header>
    );
}

function AdminLayout() {
    return (
        <RequireAdmin>
            <Outlet />
        </RequireAdmin>
    );
}

function StoreApplication() {
    const { authLoading, user } = useStore();
    return (
        <div className="store">
            <Navigation />
            <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/products" element={<ProductsPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/account" element={authLoading ? <p className="page-content notice">Checking account…</p> : user ? <Navigate to={user.isAdmin ? '/admin' : '/cart'} replace /> : <AccountPage />} />
                <Route path="/admin/login" element={<AdminLoginPage />} />
                <Route path="/admin" element={<AdminLayout />}>
                    <Route index element={<AdminDashboardPage />} />
                    <Route path="products" element={<ManageProductsPage />} />
                    <Route path="products/new" element={<ProductFormPage />} />
                    <Route path="products/:id/edit" element={<ProductFormPage />} />
                </Route>
                <Route path="*" element={<NotFoundPage />} />
            </Routes>
            <footer className="site-footer">
                <Link to="/">Electro_Ecom</Link>
                <span>•</span>
                <Link to="/contact">Contact</Link>
            </footer>
        </div>
    );
}

function App() {
    return (
        <BrowserRouter>
            <StoreProvider>
                <StoreApplication />
            </StoreProvider>
        </BrowserRouter>
    );
}

export default App;
