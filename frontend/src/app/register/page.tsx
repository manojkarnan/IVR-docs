"use client";
import Link from "next/link";
import { TrendingUp, ShieldAlert, ArrowLeft, Lock, Users, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function RegisterPage() {
  return (
    <div className="min-h-screen bg-slate-950/95 flex items-center justify-center p-4">
      <div className="w-full max-w-md animate-fade-in">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-12 h-12 rounded-[12px] bg-indigo-600 flex items-center justify-center mb-3 shadow-lg shadow-indigo-600/30">
            <TrendingUp className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">LeadFlow CRM</h1>
          <p className="text-slate-400 text-sm mt-1">Enterprise Workspace & Client Pipeline</p>
        </div>

        {/* Notice Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-[12px] p-6 shadow-2xl space-y-6">
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-semibold text-white">Public Registration Disabled</h2>
            <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
              To maintain strict role-based access and data security, employee accounts cannot be self-registered.
            </p>
          </div>

          <div className="bg-slate-800/60 rounded-xl p-4 border border-slate-700/50 space-y-2.5 text-xs text-slate-300">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
              <span>Accounts are provisioned directly by your company System Administrator.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-indigo-400 mt-0.5 flex-shrink-0" />
              <span>Please contact your administrator to obtain your login email and temporary password.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Users className="w-4 h-4 text-cyan-400 mt-0.5 flex-shrink-0" />
              <span>System Administrators can sign in using their protected Admin credentials.</span>
            </div>
          </div>

          <div className="pt-2">
            <Link href="/login" className="w-full block">
              <Button className="w-full bg-indigo-600 hover:bg-indigo-500 text-white gap-2 font-medium">
                <ArrowLeft className="w-4 h-4" />
                Return to Sign In
              </Button>
            </Link>
          </div>
        </div>

        <p className="text-center text-xs text-slate-500 mt-6">
          LeadFlow CRM • Secure Role-Based Employee Workspace
        </p>
      </div>
    </div>
  );
}
