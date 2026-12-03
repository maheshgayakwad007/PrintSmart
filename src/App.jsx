import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

const LandingPortal = lazy(() => import('./pages/LandingPortal'));
const CustomerShopPage = lazy(() => import('./pages/CustomerShopPage'));
const OwnerDashboardPage = lazy(() => import('./pages/OwnerDashboardPage'));
const ShopSettingsPage = lazy(() => import('./pages/ShopSettingsPage'));
const PlannerPortal = lazy(() => import('./pages/PlannerPortal'));

function RouteFallback() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
      <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<LandingPortal />} />
          <Route path="/share" element={<CustomerShopPage />} />
          <Route path="/shop" element={<Navigate to="/share" replace />} />
          <Route path="/shop/:shopId" element={<CustomerShopPage />} />
          <Route path="/dashboard" element={<OwnerDashboardPage />} />
          <Route path="/dashboard/settings" element={<ShopSettingsPage />} />
          <Route path="/planner" element={<PlannerPortal />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
