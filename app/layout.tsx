import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Covenant-Cyber — Intelligence Analysis & Security Workstation',
  description:
    'Lawful intelligence analysis, relationship graph visualization, evidence hashing, chronological reconstruction, and geospatial coordination.',
  openGraph: {
    title: 'Covenant-Cyber — Intelligence Analysis & Security Workstation',
    description:
      'Lawful intelligence analysis, relationship graph visualization, evidence hashing, chronological reconstruction, and geospatial coordination.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Covenant-Cyber — Intelligence Analysis & Security Workstation',
    description:
      'Lawful intelligence analysis, relationship graph visualization, evidence hashing, chronological reconstruction, and geospatial coordination.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-[#080D14] text-slate-200 antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
