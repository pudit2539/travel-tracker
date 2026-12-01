'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calculator,
  Camera,
  CheckCircle2,
  Compass,
  Moon,
  QrCode,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { DEMO_TRIP_ID } from '@/data/demoTripData';

interface LandingHeroDemoProps {
  theme: string;
  onToggleTheme: () => void;
}

export function LandingHeroDemo({ theme, onToggleTheme }: LandingHeroDemoProps) {
  const features = [
    {
      icon: <Compass className="h-5 w-5 text-blue-600 dark:text-[#4cd7f6]" />,
      title: 'จัดตารางเที่ยวพร้อมแผนสำรอง',
      desc: 'ดูเส้นทางรายวัน จุดขึ้นรถไฟ ชานชาลา และสลับแผนสำรองในคลิกเดียวเมื่อฝนตก',
    },
    {
      icon: <Camera className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />,
      title: 'สแกนใบเสร็จ AI OCR & หารบิลกลุ่ม',
      desc: 'ถ่ายรูปใบเสร็จต่างประเทศ แยกคนหาร และคำนวณยอดโอนเคลียร์หนี้ให้อัตโนมัติ',
    },
    {
      icon: <Calculator className="h-5 w-5 text-amber-600 dark:text-amber-400" />,
      title: 'ล็อกเรทแลกเปลี่ยนแม่นยำรายบิล',
      desc: 'บันทึกเรทจริง ณ วันที่จ่าย ไม่ทำให้ยอดเงินบาทของวันก่อนขยับเพี้ยนตามเรทวันใหม่',
    },
    {
      icon: <QrCode className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />,
      title: 'ตู้เซฟตั๋วและโหมดออฟไลน์ในรถไฟใต้ดิน',
      desc: 'เก็บ QR Pass ตั๋วรถไฟ และเปิดดูแผนการเดินทางได้ทันทีแม้ไม่มีสัญญาณอินเทอร์เน็ต',
    },
  ];

  return (
    <div className="min-h-[100dvh] bg-grid-pattern bg-[#f8fafd] dark:bg-[#0d131f] text-slate-900 dark:text-white flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/90 dark:border-[#24324a] bg-white/95 dark:bg-[#0d131f]/95 backdrop-blur-xl safe-top-nav">
        <div className="responsive-shell py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/app-logo.png"
              alt="Travel Tracker Logo"
              className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-[#24324a] shadow-xs shrink-0"
            />
            <div className="min-w-0">
              <span className="text-base font-black tracking-tight block truncate">
                Travel Tracker
              </span>
              <span className="text-xs font-bold text-blue-600 dark:text-[#4cd7f6] block truncate">
                สมุดแผนเที่ยวและงบประมาณกลุ่ม
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="สลับโหมดสีสว่างและมืด"
              className="min-w-[44px] min-h-[44px] p-2.5 rounded-xl border border-slate-200 dark:border-[#24324a] bg-white dark:bg-[#161c27] flex items-center justify-center cursor-pointer hover:border-blue-500 transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="h-5 w-5 text-amber-400" />
              ) : (
                <Moon className="h-5 w-5 text-slate-700" />
              )}
            </button>

            <Link
              href="/login"
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center justify-center shadow-sm transition-all"
            >
              เข้าสู่ระบบ
            </Link>
          </div>
        </div>
      </header>

      {/* Main Hero & Interactive Demo Showcase */}
      <main className="responsive-shell flex-1 py-8 sm:py-12 space-y-8">
        <section className="rounded-3xl border border-slate-200/90 dark:border-[#24324a] bg-white dark:bg-[#161c27] p-6 sm:p-10 shadow-xl space-y-6 text-center sm:text-left">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/60 text-xs font-bold text-blue-700 dark:text-[#4cd7f6]">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>ทดลองใช้งานได้ทันทีโดยไม่ต้องสมัครสมาชิก</span>
          </div>

          <div className="space-y-3 max-w-2xl">
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-white leading-tight">
              วางแผนเที่ยวต่างประเทศ คุมงบหลายสกุลเงิน และหารบิลกับเพื่อนจบในที่เดียว
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              ออกแบบสำหรับใช้งานหน้างานจริงบนมือถือ เปิดดูตารางเที่ยวรถไฟในอุโมงค์ใต้ดิน สแกนใบเสร็จด้วย AI OCR และซิงก์ยอดโอนเคลียร์บิลร่วมกันแบบเรียลไทม์
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
            <Link
              href={`/trips/${DEMO_TRIP_ID}`}
              className="min-h-[48px] px-6 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm sm:text-base font-black shadow-lg shadow-blue-500/25 inline-flex items-center justify-center gap-2 transition-all active:scale-98"
            >
              <span>ดูทริปตัวอย่าง (Interactive Demo)</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>

            <Link
              href="/login"
              className="min-h-[48px] px-6 py-3.5 rounded-2xl border border-slate-300 dark:border-[#24324a] bg-slate-50 hover:bg-slate-100 dark:bg-[#0d131f] dark:hover:bg-[#1a202c] text-slate-800 dark:text-slate-100 text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 transition-all"
            >
              <span>สร้างทริปของคุณฟรี</span>
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 pt-2 text-xs text-slate-500 dark:text-slate-400 font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" /> รองรับโหมดออฟไลน์
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-blue-500" /> แยกสิทธิ์เจ้าของ / ผู้แก้ไข / ผู้เข้าชม
            </span>
          </div>
        </section>

        {/* 4 Key Highlights Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {features.map((f) => (
            <div
              key={f.title}
              className="p-5 rounded-2xl border border-slate-200/90 dark:border-[#24324a] bg-white dark:bg-[#161c27] card-elevation space-y-2"
            >
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#0d131f] border border-slate-200/80 dark:border-[#24324a] flex items-center justify-center">
                {f.icon}
              </div>
              <h2 className="text-base font-black text-slate-900 dark:text-white">{f.title}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
