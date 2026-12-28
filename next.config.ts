import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Static export for 100% zero-backend, free Vercel Hobby deployment
  output: 'export',
  images: {
    unoptimized: true,
  },
  webpack: (config) => {
    // pdfjs-dist optionally references 'canvas' in Node environments; stub it for browser builds
    config.resolve.alias = {
      ...config.resolve.alias,
      canvas: false,
    };
    return config;
  },
};

export default nextConfig;
