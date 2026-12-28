import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-screen max-w-[440px] flex-col items-center justify-center gap-4 bg-[#FCF8F8] px-4 text-center">
      <h1 className="font-[family-name:var(--font-space-grotesk)] text-2xl font-bold text-[#1C1B1C]">
        Page not found
      </h1>
      <Link
        href="/"
        className="rounded-[10px] bg-[#760009] px-5 py-2.5 text-sm font-semibold text-white"
      >
        Back to Reading Shelf
      </Link>
    </div>
  );
}
