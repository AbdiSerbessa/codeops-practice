import React from 'react';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { Navbar } from '@/components/layout/Navbar';
import { RealtimeBadgeSync } from '@/components/layout/RealtimeBadgeSync';
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ProtectedRoute>
      <RealtimeBadgeSync />
      <div className="min-h-screen bg-slate-950 text-slate-100">
        <Navbar />
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </div>
    </ProtectedRoute>
  );
}