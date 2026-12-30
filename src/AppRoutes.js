import React, { Suspense } from 'react';
import { Navigate, useLocation } from "react-router-dom";
import { Routes, Route } from 'react-router-dom';
import AdminLayout from './Sources/layouts/AdminLayout';
import AdminTypes from './Sources/pages/AdminTypes';
import MainLayout from './Sources/layouts/MainLayout';
import Login from './Sources/pages/Login';
import Register from './Sources/pages/Register';
import ForgotPassword from './Sources/pages/ForgotPassword';
import UpdatePassword from './Sources/pages/UpdatePassword';
import AdminModels from './Sources/pages/AdminModels';
import AdminItems from './Sources/pages/AdminItems';
import Home from './Sources/pages/Home';
import AdminCarousel from './Sources/pages/AdminCarousel';
import Shop from './Sources/pages/Shop';
import CartPage from './Sources/pages/CartPage';
import ItemPage from './Sources/pages/ItemPage';
import ProfilePage from './Sources/pages/Profile';
import AdminCategories from './Sources/pages/AdminCategories';
import AdminBrands from './Sources/pages/AdminBrands';
import TermsPage from './Sources/components/TermsPage';
import PrivacyPage from './Sources/components/PrivacyPage';
import AdminOrders from './Sources/pages/AdminOrders';
import OrderSummary from './Sources/pages/OrderSummary';
import OrderSuccess from './Sources/pages/OrderSuccess';
import AuthCallback from './Sources/components/AuthCallback';
import { GoogleCallback } from './Sources/components/GoogleSignIn';
import AdminColors from './Sources/pages/AdminColors';
import FilamentColors from './Sources/pages/FilamentColors';
import Filaments from './Sources/pages/Filaments';
import FilamentCheckout from './Sources/pages/FilamentCheckout';
import AdminFilaments from './Sources/pages/AdminFilaments';
import AboutUs from './Sources/pages/AboutUs';
import AdminStudioOrders from './Sources/pages/AdminStudioOrders';
import AdminStudioPricing from './Sources/pages/AdminStudioPricing';
import AdminWorkCard from './Sources/pages/AdminWorkCard';
import AdminPrinters from './Sources/pages/AdminPrinters';
import AdminCredits from './Sources/pages/AdminCredits';
import AdminAccounts from './Sources/pages/AdminAccounts';
import AdminSpecialAccess from './Sources/pages/AdminSpecialAccess';
import Credits from './Sources/pages/Credits';
import AdminSystem from './Sources/pages/AdminSystem';
import AdminGuard from './Sources/components/AdminGuard';
import FreeTools from './Sources/pages/FreeTools';
import ErrorBoundary, { lazyWithReload } from './Sources/components/ErrorBoundary';
import { CART_ENABLED, WORKS_PATH } from './Sources/config/site';
import { PageLoader } from './Sources/components/BrandSpinner';

// old /shop links (Google, shared links) keep working, with their filters
function ToWorks() {
  const { search } = useLocation();
  return <Navigate to={`${WORKS_PATH}${search}`} replace />;
}

// Studio (Three.js + HarfBuzz) is loaded on demand so the rest of the site stays light
const Studio = lazyWithReload(() => import('./Sources/pages/Studio'));
// private tools (invited people only — Admin → Private tools), also loaded on demand
const SeparatorPage = lazyWithReload(() => import('./Sources/separators/SeparatorPage'));
const separatorsPage = (
  <MainLayout>
    <ErrorBoundary>
      <Suspense fallback={<PageLoader text="Loading…" />}>
        <SeparatorPage />
      </Suspense>
    </ErrorBoundary>
  </MainLayout>
);

const studioPage = (
  <MainLayout>
    <ErrorBoundary>
      <Suspense fallback={<PageLoader text="Loading Studio…" />}>
        <Studio />
      </Suspense>
    </ErrorBoundary>
  </MainLayout>
);

export default function AppRoutes() {
  return (
      <Routes>

        <Route path="/login" element={<MainLayout><Login /></MainLayout>} />
        <Route path="/register" element={<MainLayout><Register /></MainLayout>} />
        <Route path="/forgot-password" element={<MainLayout><ForgotPassword /></MainLayout>} />
        <Route path="/update-password" element={<MainLayout><UpdatePassword /></MainLayout>} />
        <Route path="/update-password" element={<MainLayout><UpdatePassword /></MainLayout>} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/auth/google" element={<MainLayout><GoogleCallback /></MainLayout>} />

        <Route path="/" element={<MainLayout><Home /></MainLayout>} />
        <Route path={WORKS_PATH} element={<MainLayout><Shop /></MainLayout>} />
        <Route path="/shop" element={<ToWorks />} />
        <Route path="/order-summary" element={CART_ENABLED ? <MainLayout><OrderSummary /></MainLayout> : <Navigate to={WORKS_PATH} replace />} />
        <Route path="/order-success/:orderId" element={<MainLayout><OrderSuccess /></MainLayout>} />
        <Route path="/cart" element={CART_ENABLED ? <MainLayout><CartPage /></MainLayout> : <Navigate to={WORKS_PATH} replace />} />
        <Route path="/profile" element={<MainLayout><ProfilePage /></MainLayout>} />
        <Route path="/terms" element={<MainLayout><TermsPage /></MainLayout>} />
        <Route path="/privacy" element={<MainLayout><PrivacyPage /></MainLayout>} />
        <Route path="/aboutUs" element={<MainLayout><AboutUs /></MainLayout>} />
        <Route path="/filamentColors" element={<MainLayout><FilamentColors /></MainLayout>} />
        <Route path="/filament" element={<MainLayout><Filaments /></MainLayout>} />
        <Route path="/filament/checkout" element={<MainLayout><FilamentCheckout /></MainLayout>} />
        <Route path="/item/:id" element={ <MainLayout> <ItemPage /> </MainLayout>} />
        <Route path="/studio" element={studioPage} />
        <Route path="/studio/:toolId" element={studioPage} />
        <Route path="/s/:shortId" element={studioPage} />
        <Route path="/tools" element={<MainLayout><FreeTools /></MainLayout>} />
        <Route path="/private/separators" element={separatorsPage} />
        <Route path="/credits" element={<MainLayout><Credits /></MainLayout>} />

        {/* Admin Section */}
        <Route path="admin" element={<AdminGuard><MainLayout><AdminLayout /></MainLayout></AdminGuard>} >
          <Route index element={<Navigate to="brands" replace />} />
           <Route path="category" element={<AdminCategories />} />
           <Route path="brands" element={<AdminBrands />} />
           <Route path="types" element={<AdminTypes />} />
           <Route path="models" element={<AdminModels />} />
           <Route path="items" element={<AdminItems />} />
           <Route path="carousel" element={<AdminCarousel />} />
           <Route path="work-card" element={<AdminWorkCard />} />
           <Route path="orders" element={<AdminOrders />} />
           <Route path="colors" element={<AdminColors />} />
           <Route path="filament" element={<AdminFilaments />} />
           <Route path="studio" element={<AdminStudioOrders />} />
           <Route path="pricing" element={<AdminStudioPricing />} />
           <Route path="printers" element={<AdminPrinters />} />
           <Route path="credits" element={<AdminCredits />} />
           <Route path="accounts" element={<AdminAccounts />} />
           <Route path="private-access" element={<AdminSpecialAccess />} />
           <Route path="system" element={<AdminSystem />} />
          {/*<Route path="benefits" element={<AdminBenefits />} />
          <Route path="home" element={<AdminHome />} />
          <Route path="shop" element={<AdminShop />} />
          <Route path="ourModels" element={<AdminOurModels />} /> */}
        </Route>

        <Route 
          path="*" 
          element={
            window.location.pathname === '/sitemap.xml' 
              ? null // Returns nothing, letting the browser hit the server
              : <Navigate to="/" replace />
          } 
        />   
      </Routes>
  );
}
